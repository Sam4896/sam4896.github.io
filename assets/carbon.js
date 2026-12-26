(function () {
  'use strict';

  const minimumClamps = 3;
  const maximumClamps = 6;
  const minimumClampGap = 0.065;
  const spacingTransitionDuration = 240;
  const starterClamps = [
    { position: 0.06, pull: 0.12 },
    { position: 0.20, pull: 0.54 },
    { position: 0.36, pull: 0.72 },
    { position: 0.76, pull: 0.45 },
  ];
  const sheetCorners = [
    { x: 0.134, y: 0.355 },
    { x: 0.647, y: 0.202 },
    { x: 0.863, y: 0.608 },
    { x: 0.349, y: 0.806 },
  ];
  const accent = '#d7ff58';
  const edgeLocations = ['along the back edge', 'along the right edge', 'along the front edge', 'along the left edge'];
  const meshSize = 30;
  const twillCells = 48;
  const textureCellSize = 16;
  const textureSize = 4 * textureCellSize;
  const twillTexture = new Uint8Array(textureSize * textureSize);
  for (let row = 0; row < textureSize; row += 1) {
    for (let column = 0; column < textureSize; column += 1) {
      const lengthwise = (Math.floor(row / textureCellSize) + Math.floor(column / textureCellSize)) % 4 < 2;
      const acrossBundle = (lengthwise ? column : row) % textureCellSize;
      const crown = Math.sin(acrossBundle / (textureCellSize - 1) * Math.PI);
      const strand = acrossBundle % 3 === 1 ? 1 : 0;
      twillTexture[row * textureSize + column] = Math.round(3 + 9 * crown + strand + (lengthwise ? 1 : 0));
    }
  }
  const shadeBytes = new Uint8ClampedArray(256 * 16 * 4);
  for (let lightLevel = 0; lightLevel < 256; lightLevel += 1) {
    for (let textureLevel = 0; textureLevel < 16; textureLevel += 1) {
      const byteIndex = (lightLevel * 16 + textureLevel) * 4;
      const luminance = lightLevel * (0.50 + textureLevel * 0.051);
      shadeBytes[byteIndex] = luminance - 3;
      shadeBytes[byteIndex + 1] = luminance + 3;
      shadeBytes[byteIndex + 2] = luminance + 2;
      shadeBytes[byteIndex + 3] = 255;
    }
  }
  const packedShades = new Uint32Array(shadeBytes.buffer);

  /** Return a number within the supplied inclusive bounds. */
  function bounded(value, minimum, maximum) {
    return Math.max(minimum, Math.min(value, maximum));
  }

  /** Return a perimeter fraction, wrapping at the corner where the edges meet. */
  function circularPosition(position) {
    return ((position % 1) + 1) % 1;
  }

  /** Measure the shorter distance between two fractions around the perimeter. */
  function perimeterDistance(first, second) {
    const distance = Math.abs(circularPosition(first) - circularPosition(second));
    return Math.min(distance, 1 - distance);
  }

  /** Return the shortest signed displacement from one fraction to another. */
  function shortestPerimeterTravel(start, finish) {
    return circularPosition(finish - start + 0.5) - 0.5;
  }

  /** Ease a clamped zero-to-one input into a continuous change of slope. */
  function smoothStep(value) {
    const fraction = bounded(value, 0, 1);
    return fraction * fraction * (3 - 2 * fraction);
  }

  /** Allocate the four starting clamps and select number one. */
  function createState() {
    return {
      clamps: starterClamps.map((clamp) => ({ ...clamp })),
      selected: 0,
      savedArrangement: null,
    };
  }

  /** Select an existing zero-based clamp index without changing the arrangement. */
  function selectClamp(state, index) {
    return index >= 0 && index < state.clamps.length ? { ...state, selected: index } : state;
  }

  /** Return the allowed perimeter bounds in the same unwrapped turn as the selected clamp. */
  function clampPositionSpan(clamps, selected) {
    const position = clamps[selected].position;
    let distanceToPrevious = 1;
    let distanceToNext = 1;
    clamps.forEach((clamp, index) => {
      if (index === selected) return;
      distanceToPrevious = Math.min(distanceToPrevious, circularPosition(position - clamp.position));
      distanceToNext = Math.min(distanceToNext, circularPosition(clamp.position - position));
    });

    // Keep the span continuous across the seam. Geometry wraps fractions only when it uses them.
    return {
      start: position - Math.max(0, distanceToPrevious - minimumClampGap),
      end: position + Math.max(0, distanceToNext - minimumClampGap),
    };
  }

  /** Convert a position slider fraction to a location inside the selected clamp's available span. */
  function positionFromSlider(state, fraction) {
    const span = clampPositionSpan(state.clamps, state.selected);
    return interpolate(span.start, span.end, bounded(fraction, 0, 1));
  }

  /** Convert the selected clamp's unwrapped position to a position slider fraction. */
  function sliderFromPosition(state) {
    const span = clampPositionSpan(state.clamps, state.selected);
    return span.end > span.start ? bounded((state.clamps[state.selected].position - span.start) / (span.end - span.start), 0, 1) : 0.5;
  }

  /** Apply an unwrapped perimeter position or a zero-to-one pull to the selected clamp. */
  function changeClamp(state, changes) {
    const currentClamp = state.clamps[state.selected];
    const span = clampPositionSpan(state.clamps, state.selected);
    const position = Number.isFinite(changes.position) ? bounded(changes.position, span.start, span.end) : currentClamp.position;
    const pull = Number.isFinite(changes.pull) ? bounded(changes.pull, 0, 1) : currentClamp.pull;
    if (position === currentClamp.position && pull === currentClamp.pull) return state;

    return {
      ...state,
      clamps: state.clamps.map((clamp, index) => index === state.selected ? { position, pull } : clamp),
      savedArrangement: null,
    };
  }

  /** Add a selected clamp halfway along the largest open arc, up to the clamp limit. */
  function addClamp(state) {
    if (state.clamps.length === maximumClamps) return state;

    const positions = state.clamps.map((clamp) => circularPosition(clamp.position)).sort((first, second) => first - second);
    let largestGap = 0;
    let newPosition = positions[0];
    positions.forEach((position, index) => {
      const gapEnd = index + 1 === positions.length ? positions[0] + 1 : positions[index + 1];
      const gapLength = gapEnd - position;
      if (gapLength > largestGap) {
        largestGap = gapLength;
        newPosition = circularPosition(position + gapLength / 2);
      }
    });

    return {
      clamps: [...state.clamps, { position: newPosition, pull: 0.66 }],
      selected: state.clamps.length,
      savedArrangement: null,
    };
  }

  /** Remove the selected clamp, keeping selection valid and at least three clamps. */
  function removeClamp(state) {
    if (state.clamps.length === minimumClamps) return state;

    const clamps = state.clamps.filter((clamp, index) => index !== state.selected);
    return {
      clamps,
      selected: Math.min(state.selected, clamps.length - 1),
      savedArrangement: null,
    };
  }

  /** Space the clamps evenly without changing their order or pull, or restore the saved setup. */
  function toggleSolution(state) {
    if (state.savedArrangement) return state.savedArrangement;

    const spacing = 1 / state.clamps.length;
    const positionsInOrder = state.clamps.map((clamp, index) => ({
      position: circularPosition(clamp.position),
      index,
    })).sort((first, second) => first.position - second.position);
    // The mean offset makes the total squared travel as small as possible while preserving order.
    const startingPosition = positionsInOrder.reduce((total, clamp, orderIndex) => (
      total + clamp.position - orderIndex * spacing
    ), 0) * spacing;
    const clamps = state.clamps.map((clamp) => ({ ...clamp }));
    positionsInOrder.forEach((clamp, orderIndex) => {
      clamps[clamp.index].position = circularPosition(startingPosition + orderIndex * spacing);
    });

    return {
      ...state,
      clamps,
      savedArrangement: state,
    };
  }

  /** Interpolate the displayed arrangement between corresponding clamps without wrapping the long way around. */
  function interpolateArrangement(start, finish, progress) {
    if (progress <= 0) return { ...finish, clamps: start.clamps };
    if (progress >= 1) return finish;
    const easedProgress = smoothStep(progress);
    return {
      ...finish,
      clamps: finish.clamps.map((clamp, index) => {
        const startingClamp = start.clamps[index];
        const distance = shortestPerimeterTravel(startingClamp.position, clamp.position);
        return {
          position: circularPosition(startingClamp.position + distance * easedProgress),
          pull: interpolate(startingClamp.pull, clamp.pull, easedProgress),
        };
      }),
    };
  }

  /**
   * Return illustrative fold amplitude at a perimeter fraction. Large unsupported
   * spans buckle independently of the shorter folds next to a loose gripper.
   */
  function edgeSlack(clamps, position) {
    let distanceBeyondSupport = 1;
    let neighboringFold = 0;
    for (const clamp of clamps) {
      const distance = perimeterDistance(clamp.position, position);
      // Pull reaches a little farther from a taut jaw, but a long open span remains unsupported.
      const supportReach = 0.098 + 0.052 * clamp.pull;
      distanceBeyondSupport = Math.min(distanceBeyondSupport, distance - supportReach);
      // The jaws hold the fabric at the contact point. Loose fabric can buckle just to either side.
      const shoulder = smoothStep(distance / 0.021) * smoothStep((0.062 - distance) / 0.041);
      neighboringFold = Math.max(neighboringFold, shoulder * 0.9 * (1 - clamp.pull) ** 2.6);
    }

    const unsupportedFold = smoothStep(distanceBeyondSupport / 0.122);
    return Math.max(unsupportedFold, neighboringFold);
  }

  /** Average the fold amplitude at uniform perimeter samples for the trial score. */
  function meanSlack(clamps) {
    const sampleCount = 160;
    let totalSlack = 0;
    for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
      totalSlack += edgeSlack(clamps, sampleIndex / sampleCount);
    }
    return totalSlack / sampleCount;
  }

  /** Describe the largest crest-to-trough height across the four rendered edges. */
  function sheetCondition(clamps) {
    let largestHeightRange = 0;
    let worstEdge = 0;
    for (let edgeIndex = 0; edgeIndex < edgeLocations.length; edgeIndex += 1) {
      let lowestHeight = Infinity;
      let highestHeight = -Infinity;
      for (let step = 0; step <= meshSize; step += 1) {
        const { across, down } = perimeterPoint((edgeIndex + step / meshSize) / edgeLocations.length);
        const height = sheetHeight(across, down, clamps);
        lowestHeight = Math.min(lowestHeight, height);
        highestHeight = Math.max(highestHeight, height);
      }
      const heightRange = highestHeight - lowestHeight;
      if (heightRange > largestHeightRange) {
        largestHeightRange = heightRange;
        worstEdge = edgeIndex;
      }
    }
    const location = edgeLocations[worstEdge];
    if (largestHeightRange > 0.035) return `Deep folds ${location}`;
    if (largestHeightRange > 0.022) return `Ripples ${location}`;
    if (largestHeightRange > 0.008) return `Light ripples ${location}`;
    return 'Edges lie flat';
  }

  /** Return two search dimensions per gripper, its position and force controls. */
  function carbonSearchDimensions(state) {
    return state.clamps.length * 2;
  }

  /** Propose one signed position or force step, preserving gripper order and count. */
  function proposeCarbonSetting(state, dimension, signedStep) {
    const index = Math.floor(dimension / 2);
    const clamp = state.clamps[index];
    const selectedGrip = selectClamp(state, index);
    if (dimension % 2 === 1) {
      // Force only bends the sheet near one jaw, so cover a wider part of its slider per trial.
      return changeClamp(selectedGrip, { pull: clamp.pull + signedStep * 1.3 });
    }
    const span = clampPositionSpan(state.clamps, index);
    // Keep an early trial local even when a gripper has a large open arc on either side.
    const searchSpan = Math.min(span.end - span.start, 0.22);
    return changeClamp(selectedGrip, { position: clamp.position + signedStep * searchSpan });
  }

  /** Score one trial by the mean amplitude of the folds it would draw. */
  function carbonLoss(state) {
    return meanSlack(state.clamps);
  }

  /** Convert a perimeter fraction to coordinates on the unprojected square. */
  function perimeterPoint(position) {
    const edgePosition = circularPosition(position) * 4;
    if (edgePosition < 1) return { across: edgePosition, down: 0 };
    if (edgePosition < 2) return { across: 1, down: edgePosition - 1 };
    if (edgePosition < 3) return { across: 3 - edgePosition, down: 1 };
    return { across: 0, down: 4 - edgePosition };
  }

  /** Blend two screen coordinates or scalar values at a given fraction. */
  function interpolate(start, end, fraction) {
    return start + (end - start) * fraction;
  }

  /** Compute edge-localized deformation, reusing cached support when sampling a regular mesh. */
  function sheetHeight(across, down, clamps, supportProfile) {
    const edgeDistances = [down, 1 - across, 1 - down, across];
    const edgeProgress = [across, down, 1 - across, 1 - down];
    let height = 0;
    for (let edgeIndex = 0; edgeIndex < 4; edgeIndex += 1) {
      const distanceInward = edgeDistances[edgeIndex];
      if (distanceInward > 0.48) continue;

      const progress = edgeProgress[edgeIndex];
      const slack = supportProfile
        ? supportProfile[edgeIndex][Math.round(progress * (supportProfile[edgeIndex].length - 1))]
        : edgeSlack(clamps, (edgeIndex + progress) / 4);
      const envelope = Math.exp(-7.8 * distanceInward);
      const phase = progress * 18.5 + 13.2 * distanceInward + edgeIndex * 1.73 + Math.sin(progress * 7.4) * 0.95;
      // The broad curl bends the edge, while two wave sizes break it into irregular folds.
      height += slack * envelope * (
        0.018 + 0.047 * Math.sin(phase) + 0.010 * Math.sin(phase * 2.12 + 0.65)
      );
    }
    return height + 0.006 * Math.sin(Math.PI * across) * Math.sin(Math.PI * down);
  }

  /** Project a deformed sheet coordinate into the current canvas in CSS pixels. */
  function project(across, down, height, width, canvasHeight) {
    const topLeft = sheetCorners[0];
    const topRight = sheetCorners[1];
    const bottomRight = sheetCorners[2];
    const bottomLeft = sheetCorners[3];
    const lightLift = height * Math.min(width, canvasHeight * 1.65);
    return {
      x: width * interpolate(interpolate(topLeft.x, topRight.x, across), interpolate(bottomLeft.x, bottomRight.x, across), down) + lightLift * 0.11,
      y: canvasHeight * interpolate(interpolate(topLeft.y, topRight.y, across), interpolate(bottomLeft.y, bottomRight.y, across), down) - lightLift,
      height,
    };
  }

  /** Set a closed polygon as the current path, with an optional vertical offset. */
  function tracePolygon(context, points, verticalOffset = 0) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y + verticalOffset);
    for (let pointIndex = 1; pointIndex < points.length; pointIndex += 1) {
      context.lineTo(points[pointIndex].x, points[pointIndex].y + verticalOffset);
    }
    context.closePath();
  }

  /** Return the sampled points along the boundary of the surface mesh in clockwise order. */
  function meshBoundary(mesh, meshSize) {
    const bottom = mesh[meshSize].slice(0, meshSize).reverse();
    const right = mesh.slice(1, meshSize).map((row) => row[meshSize]);
    const left = mesh.slice(1, meshSize).reverse().map((row) => row[0]);
    return [...mesh[0], ...right, mesh[meshSize][meshSize], ...bottom, ...left];
  }

  /** Draw the softened contact silhouette, layered laminate edge, and dark backing. */
  function paintBacking(context, boundary, scale) {
    context.save();
    context.shadowColor = 'rgba(0, 0, 0, 0.78)';
    context.shadowBlur = 22 * scale;
    context.shadowOffsetY = 14 * scale;
    tracePolygon(context, boundary, 4 * scale);
    context.fillStyle = 'rgba(4, 6, 6, 0.88)';
    context.fill();
    context.restore();

    tracePolygon(context, boundary, 2.8 * scale);
    context.fillStyle = '#2c3331';
    context.fill();
    tracePolygon(context, boundary, 1.6 * scale);
    context.fillStyle = '#0b0f0f';
    context.fill();
    tracePolygon(context, boundary);
    context.fillStyle = '#212827';
    context.fill();
  }

  /** Shade one projected vertex using the cloth slope and how tightly it bends at a crest. */
  function vertexLight(mesh, row, column, meshSize) {
    const vertexHeight = mesh[row][column].height;
    const left = mesh[row][Math.max(0, column - 1)].height;
    const right = mesh[row][Math.min(meshSize, column + 1)].height;
    const above = mesh[Math.max(0, row - 1)][column].height;
    const below = mesh[Math.min(meshSize, row + 1)][column].height;
    const slopeAcross = (right - left) * meshSize / (column > 0 && column < meshSize ? 2 : 1);
    const slopeDown = (below - above) * meshSize / (row > 0 && row < meshSize ? 2 : 1);
    const normalLength = Math.sqrt(slopeAcross * slopeAcross + slopeDown * slopeDown + 1);
    const glancingLight = (-slopeAcross * 0.35 - slopeDown * 0.21 + 0.78) / normalLength;
    const keyReflection = (slopeAcross * 0.44 - slopeDown * 0.61 + 0.66) / normalLength;
    const reflectedLight = Math.pow(Math.max(0, keyReflection), 9) * 115;
    const bendAcross = column > 0 && column < meshSize ? 2 * vertexHeight - left - right : 0;
    const bendDown = row > 0 && row < meshSize ? 2 * vertexHeight - above - below : 0;
    // Outward bends catch the raking reflection. Inward bends deepen the adjacent trough.
    const ridge = (bendAcross + bendDown) * meshSize * meshSize;
    const crestSheen = 104 * smoothStep((ridge - 0.65) / 10);
    const foldShadow = 17 * smoothStep((-ridge - 1.8) / 8.5);
    const softTopLight = Math.sin((row / meshSize * 0.45 + column / meshSize * 0.65 + 0.04) * Math.PI) * 10;
    return bounded(14 + glancingLight * 38 + reflectedLight + crestSheen - foldShadow + softTopLight, 0, 255);
  }

  /** Rasterize one projected triangle, interpolating its light and twill coordinates per screen pixel. */
  function rasterTriangle(pixels, width, height, first, second, third) {
    const firstSideX = second.rasterX - first.rasterX;
    const firstSideY = second.rasterY - first.rasterY;
    const secondSideX = third.rasterX - first.rasterX;
    const secondSideY = third.rasterY - first.rasterY;
    const area = firstSideX * secondSideY - firstSideY * secondSideX;
    if (Math.abs(area) < 0.001) return;

    const left = Math.max(0, Math.floor(Math.min(first.rasterX, second.rasterX, third.rasterX)));
    const top = Math.max(0, Math.floor(Math.min(first.rasterY, second.rasterY, third.rasterY)));
    const right = Math.min(width, Math.ceil(Math.max(first.rasterX, second.rasterX, third.rasterX)));
    const bottom = Math.min(height, Math.ceil(Math.max(first.rasterY, second.rasterY, third.rasterY)));
    const secondWeightStep = secondSideY / area;
    const thirdWeightStep = -firstSideY / area;
    const secondLightChange = second.light - first.light;
    const thirdLightChange = third.light - first.light;
    const secondTextureXChange = second.textureX - first.textureX;
    const thirdTextureXChange = third.textureX - first.textureX;
    const secondTextureYChange = second.textureY - first.textureY;
    const thirdTextureYChange = third.textureY - first.textureY;
    const textureMask = textureSize - 1;
    const rowStartX = left + 0.5 - first.rasterX;

    for (let row = top; row < bottom; row += 1) {
      const sampleY = row + 0.5 - first.rasterY;
      let secondWeight = (rowStartX * secondSideY - sampleY * secondSideX) / area;
      let thirdWeight = (firstSideX * sampleY - firstSideY * rowStartX) / area;
      let pixelIndex = row * width + left;
      for (let column = left; column < right; column += 1) {
        // The three weights sum to one inside the triangle. A tolerance avoids cracks at welded edges.
        if (secondWeight >= -0.0001 && thirdWeight >= -0.0001 && secondWeight + thirdWeight <= 1.0001) {
          const light = (first.light + secondWeight * secondLightChange + thirdWeight * thirdLightChange) | 0;
          const textureX = (first.textureX + secondWeight * secondTextureXChange + thirdWeight * thirdTextureXChange) & textureMask;
          const textureY = (first.textureY + secondWeight * secondTextureYChange + thirdWeight * thirdTextureYChange) & textureMask;
          const textureLevel = twillTexture[textureY * textureSize + textureX];
          pixels[pixelIndex] = packedShades[light * 16 + textureLevel];
        }
        secondWeight += secondWeightStep;
        thirdWeight += thirdWeightStep;
        pixelIndex += 1;
      }
    }
  }

  /** Update the reusable transparent material layer when the sheet geometry or canvas size changes. */
  function paintTwillLayer(layer, mesh, meshSize, width, height) {
    const rasterScale = Math.min(1, 740 / width, 460 / height);
    const rasterWidth = Math.max(1, Math.round(width * rasterScale));
    const rasterHeight = Math.max(1, Math.round(height * rasterScale));
    if (!layer.image || layer.canvas.width !== rasterWidth || layer.canvas.height !== rasterHeight) {
      layer.canvas.width = rasterWidth;
      layer.canvas.height = rasterHeight;
      layer.image = layer.context.createImageData(rasterWidth, rasterHeight);
      layer.pixels = new Uint32Array(layer.image.data.buffer);
    }
    layer.pixels.fill(0);

    for (let row = 0; row <= meshSize; row += 1) {
      for (let column = 0; column <= meshSize; column += 1) {
        const vertex = mesh[row][column];
        vertex.rasterX = vertex.x * rasterWidth / width;
        vertex.rasterY = vertex.y * rasterHeight / height;
        vertex.textureX = column / meshSize * twillCells * textureCellSize;
        vertex.textureY = row / meshSize * twillCells * textureCellSize;
        vertex.light = vertexLight(mesh, row, column, meshSize);
      }
    }
    for (let row = 0; row < meshSize; row += 1) {
      for (let column = 0; column < meshSize; column += 1) {
        const topLeft = mesh[row][column];
        const topRight = mesh[row][column + 1];
        const bottomLeft = mesh[row + 1][column];
        const bottomRight = mesh[row + 1][column + 1];
        rasterTriangle(layer.pixels, rasterWidth, rasterHeight, topLeft, topRight, bottomLeft);
        rasterTriangle(layer.pixels, rasterWidth, rasterHeight, topRight, bottomRight, bottomLeft);
      }
    }
    layer.context.putImageData(layer.image, 0, 0);
  }

  /** Trace a metal component in the grip's local coordinates with an optional beveled edge. */
  function paintMetalPiece(context, coordinates, fill, border) {
    tracePolygon(context, coordinates.map(([x, y]) => ({ x, y })));
    context.fillStyle = fill;
    context.fill();
    if (border) {
      context.strokeStyle = border;
      context.lineWidth = 0.65;
      context.stroke();
    }
  }

  /** Create a linear gradient whose stops describe the reflection across a metal face. */
  function metalGradient(context, startX, startY, endX, endY, stops) {
    const gradient = context.createLinearGradient(startX, startY, endX, endY);
    for (const [offset, color] of stops) gradient.addColorStop(offset, color);
    return gradient;
  }

  /** Add a small recessed fastener and its milled slot to the rendered grip. */
  function paintFastener(context, x, y) {
    context.beginPath();
    context.arc(x, y, 2.25, 0, 2 * Math.PI);
    context.fillStyle = '#202624';
    context.fill();
    context.beginPath();
    context.arc(x - 0.28, y - 0.35, 1.53, 0, 2 * Math.PI);
    context.fillStyle = '#b7bdaf';
    context.fill();
    context.beginPath();
    context.moveTo(x - 1.3, y + 0.25);
    context.lineTo(x + 1.0, y - 0.75);
    context.lineWidth = 0.6;
    context.strokeStyle = '#303635';
    context.stroke();
  }

  /** Locate a gripper on the deformed sheet and return its screen tangent and outward normal. */
  function gripFrame(clamps, clamp, width, height) {
    const start = perimeterPoint(clamp.position - 0.006);
    const finish = perimeterPoint(clamp.position + 0.006);
    const edgePoint = perimeterPoint(clamp.position);
    const anchor = project(edgePoint.across, edgePoint.down, sheetHeight(edgePoint.across, edgePoint.down, clamps), width, height);
    const tangentStart = project(start.across, start.down, 0, width, height);
    const tangentFinish = project(finish.across, finish.down, 0, width, height);
    const tangentLength = Math.hypot(tangentFinish.x - tangentStart.x, tangentFinish.y - tangentStart.y);
    const tangentX = (tangentFinish.x - tangentStart.x) / tangentLength;
    const tangentY = (tangentFinish.y - tangentStart.y) / tangentLength;
    const plateCenter = 32 + 4 * (1 - clamp.pull);
    return { anchor, tangentX, tangentY, outwardX: tangentY, outwardY: -tangentX, plateCenter };
  }

  /** Draw the selected force outward from the plate, shortening the arrow to fit the canvas. */
  function paintPullArrow(context, frame, force, width, height, scale) {
    const { anchor, tangentX, tangentY, outwardX, outwardY, plateCenter } = frame;
    const plateEnd = plateCenter + 11;
    const padding = 6 * scale;
    // Intersect the outward ray with the padded canvas so both sides of the arrowhead fit.
    const horizontalLimit = outwardX < 0 ? padding : width - padding;
    const verticalLimit = outwardY < 0 ? padding : height - padding;
    const distanceToHorizontalLimit = outwardX ? (horizontalLimit - anchor.x) / outwardX : Infinity;
    const distanceToVerticalLimit = outwardY ? (verticalLimit - anchor.y) / outwardY : Infinity;
    const maximumLength = Math.min(34, Math.min(distanceToHorizontalLimit, distanceToVerticalLimit) / scale - plateEnd);
    if (maximumLength < 2) return;

    const length = maximumLength * interpolate(0.35, 1, force);
    const tip = plateEnd + length;
    const headSize = Math.min(length * 0.45, interpolate(3, 5, force));
    context.save();
    context.transform(tangentX * scale, tangentY * scale, outwardX * scale, outwardY * scale, anchor.x, anchor.y);
    context.beginPath();
    context.moveTo(0, plateEnd - 0.5);
    context.lineTo(0, tip);
    context.moveTo(-headSize * 0.72, tip - headSize);
    context.lineTo(0, tip);
    context.lineTo(headSize * 0.72, tip - headSize);
    context.strokeStyle = '#e6efce';
    context.lineWidth = interpolate(1.05, 1.8, force);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.stroke();
    context.restore();
  }

  /** Paint a steel gripper, optionally labeling its plate, and return its center in screen coordinates. */
  function paintGrip(context, frame, clampIndex, selectedGrip, scale, showLabel = true) {
    const { anchor, tangentX, tangentY, outwardX, outwardY, plateCenter } = frame;

    context.save();
    context.transform(tangentX * scale, tangentY * scale, outwardX * scale, outwardY * scale, anchor.x, anchor.y);
    context.shadowColor = 'rgba(0,0,0,0.84)';
    context.shadowBlur = 8 * scale;
    context.shadowOffsetY = 4 * scale;
    paintMetalPiece(context, [[-19, -9], [15, -9], [19, -5], [19, 13], [14, 17], [14, plateCenter + 11], [-14, plateCenter + 11], [-16, 16], [-19, 11]], '#080b0a');
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;

    const bodyMetal = metalGradient(context, -18, 0, 18, 10, [[0, '#222a28'], [0.26, '#79827c'], [0.51, '#aeb5a8'], [0.67, '#545e58'], [1, '#303935']]);
    const jawMetal = metalGradient(context, 0, -9, 0, 12, [[0, '#b9c3b9'], [0.15, '#727e76'], [0.54, '#46504c'], [0.71, '#909a90'], [1, '#35413c']]);
    const screwMetal = metalGradient(context, -4, 0, 4, 0, [[0, '#262d28'], [0.35, '#a5b1a3'], [0.62, '#7b837a'], [1, '#292f2b']]);
    paintMetalPiece(context, [[-18, -6], [14, -6], [19, -2], [19, 11], [14, 15], [-14, 15], [-19, 10]], bodyMetal, '#87958b');
    paintMetalPiece(context, [[-18, -7], [-15, -10], [14, -10], [18, -7], [18, 2], [14, 5], [-15, 5], [-18, 2]], jawMetal, '#a0a9a0');
    paintMetalPiece(context, [[-15, -4], [-11, -7], [12, -7], [15, -4], [13, -1], [-13, -1]], '#373e3b', '#69766d');
    paintMetalPiece(context, [[-12, 9], [12, 9], [10, 14], [-10, 14]], '#18201d', '#636e67');
    paintMetalPiece(context, [[-4, 4], [4, 4], [4, plateCenter - 6], [-4, plateCenter - 6]], screwMetal, '#79847a');
    context.lineWidth = 0.8;
    context.strokeStyle = '#333b35';
    for (let threadPosition = 12; threadPosition < plateCenter - 5; threadPosition += 2.7) {
      context.beginPath();
      context.moveTo(-3.5, threadPosition);
      context.lineTo(3.2, threadPosition + 0.7);
      context.stroke();
    }
    paintFastener(context, -12, 5.2);
    paintFastener(context, 12, 5.2);

    const gripPlate = selectedGrip
      ? metalGradient(context, -13, plateCenter - 6, 13, plateCenter + 9, [[0, '#ebff9b'], [0.48, accent], [1, '#a5c841']])
      : metalGradient(context, -13, plateCenter - 6, 13, plateCenter + 9, [[0, '#66756d'], [0.42, '#3a4841'], [1, '#202a25']]);
    paintMetalPiece(context, [[-13, plateCenter - 10], [13, plateCenter - 10], [17, plateCenter - 6], [17, plateCenter + 6], [13, plateCenter + 11], [-13, plateCenter + 11], [-17, plateCenter + 6], [-17, plateCenter - 6]], gripPlate, selectedGrip ? '#e5ff83' : '#89958c');
    context.restore();

    const center = { x: anchor.x + outwardX * scale * plateCenter, y: anchor.y + outwardY * scale * plateCenter };
    if (!showLabel) return center;
    context.font = `700 ${Math.max(12, Math.round(14 * scale))}px ui-monospace, monospace`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = selectedGrip ? '#182008' : '#f1f5ea';
    context.fillText(String(clampIndex + 1), center.x, center.y + 0.35);
    return center;
  }

  /** Draw the shaded material and grips, returning their centers and reusing unchanged material. */
  function drawSheet(context, width, height, state, layer, showControls = true) {
    context.clearRect(0, 0, width, height);
    const scale = bounded(Math.min(width / 610, height / 390), 0.52, 1.12);
    if (layer.clamps !== state.clamps || layer.displayWidth !== width || layer.displayHeight !== height) {
      // Vertices aligned perpendicular to an edge share the same perimeter support sample.
      const supportProfile = Array.from({ length: 4 }, (_, edgeIndex) => (
        Array.from({ length: meshSize + 1 }, (_, step) => edgeSlack(state.clamps, (edgeIndex + step / meshSize) / 4))
      ));
      const mesh = Array.from({ length: meshSize + 1 }, (_, row) => (
        Array.from({ length: meshSize + 1 }, (_, column) => {
          const across = column / meshSize;
          const down = row / meshSize;
          return project(across, down, sheetHeight(across, down, state.clamps, supportProfile), width, height);
        })
      ));
      layer.boundary = meshBoundary(mesh, meshSize);
      paintTwillLayer(layer, mesh, meshSize, width, height);
      layer.clamps = state.clamps;
      layer.displayWidth = width;
      layer.displayHeight = height;
    }
    paintBacking(context, layer.boundary, scale);
    context.drawImage(layer.canvas, 0, 0, width, height);
    tracePolygon(context, layer.boundary);
    context.strokeStyle = 'rgba(159, 177, 166, 0.24)';
    context.lineWidth = 0.75 * scale;
    context.stroke();

    const gripFrames = state.clamps.map((clamp) => gripFrame(state.clamps, clamp, width, height));
    if (!showControls) {
      return gripFrames.map((frame, index) => paintGrip(context, frame, index, false, scale, false));
    }
    // Put the force cue under all the hardware so it cannot cover another gripper's number.
    paintPullArrow(context, gripFrames[state.selected], state.clamps[state.selected].pull, width, height, scale);
    const gripCenters = gripFrames.map((frame, index) => (
      index === state.selected ? null : paintGrip(context, frame, index, false, scale)
    ));
    gripCenters[state.selected] = paintGrip(context, gripFrames[state.selected], state.selected, true, scale);
    return gripCenters;
  }

  /**
   * Bind an introductory forming sequence to a canvas and return its frame renderer.
   * The caller supplies progress from zero to one and owns the animation timing.
   * Return null if drawing is unavailable so the page can show static citations.
   */
  function createFormingFigure(canvas) {
    const context = canvas.getContext('2d');
    const materialCanvas = canvas.ownerDocument.createElement('canvas');
    const materialContext = materialCanvas.getContext('2d');
    if (!context || !materialContext) return null;
    const materialLayer = { canvas: materialCanvas, context: materialContext };

    // Leave the front-right corner unsupported so the opening silhouette shows a deep fold.
    const looseArrangement = { clamps: [
      { position: 0.05, pull: 0.22 },
      { position: 0.275, pull: 0.39 },
      { position: 0.72, pull: 0.28 },
      { position: 0.96, pull: 0.34 },
    ] };
    const tautArrangement = {
      clamps: looseArrangement.clamps.map((_, index) => ({ position: (index + 0.5) / 4, pull: 0.98 })),
    };

    /** Paint one interpolated arrangement at the intrinsic canvas size, even before layout. */
    return function render(progress) {
      const arrangement = interpolateArrangement(looseArrangement, tautArrangement, bounded(progress, 0, 1));
      drawSheet(context, canvas.width, canvas.height, arrangement, materialLayer, false);
    };
  }

  /** Connect the demonstration to its native controls and redraw its canvas after an interaction or resize. */
  function mountCarbonDemo() {
    const canvas = document.querySelector('#sheet');
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;
    const materialCanvas = document.createElement('canvas');
    const materialContext = materialCanvas.getContext('2d');
    if (!materialContext) return;
    const materialLayer = { canvas: materialCanvas, context: materialContext };

    const scope = canvas.closest('.lab');
    const grips = scope.querySelector('#grips');
    const position = scope.querySelector('#position');
    const pull = scope.querySelector('#pull');
    const add = scope.querySelector('#add');
    const remove = scope.querySelector('#remove');
    const suggest = scope.querySelector('[data-role="suggest"]');
    const reset = scope.querySelector('[data-role="reset"]');
    const result = scope.querySelector('[data-role="result"]');
    const selected = scope.querySelector('#selected');
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const announcement = document.createElement('span');
    announcement.className = 'sr-only';
    announcement.setAttribute('role', 'status');
    announcement.setAttribute('aria-atomic', 'true');
    grips.after(announcement);
    let state = null;
    let displayedState = null;
    let gripCenters = [];
    let pendingFrame = null;
    let spacingTransition = null;

    /** Use the available size and a capped pixel ratio for a sharp, bounded drawing. */
    function render(frameTime) {
      pendingFrame = null;
      displayedState = state;
      if (spacingTransition && !motionPreference.matches) {
        const progress = (frameTime - spacingTransition.startTime) / spacingTransitionDuration;
        if (progress < 1) {
          displayedState = interpolateArrangement(spacingTransition.start, state, progress);
          queueRender();
        } else {
          spacingTransition = null;
        }
      } else {
        spacingTransition = null;
      }

      const { width, height } = canvas.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2, 1500 / Math.max(width, height));
      const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
      const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      gripCenters = drawSheet(context, width, height, displayedState, materialLayer);
    }

    /** Schedule one repaint with the latest controls. The canvas has no running animation. */
    function queueRender() {
      if (pendingFrame === null) pendingFrame = window.requestAnimationFrame(render);
    }

    /** Render a saved arrangement to the comparison canvas using the main canvas's pixel scale. */
    function snapshot(snapshotCanvas, arrangement) {
      const { width, height } = canvas.getBoundingClientRect();
      const snapshotContext = snapshotCanvas.getContext('2d');
      if (!snapshotContext || width <= 0 || height <= 0) return;
      snapshotCanvas.width = canvas.width;
      snapshotCanvas.height = canvas.height;
      snapshotContext.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      drawSheet(snapshotContext, width, height, arrangement, materialLayer);
    }

    /** Update text only when it changes so quiet edits do not retrigger a live region. */
    function setText(element, text) {
      if (element.textContent !== text) element.textContent = text;
    }

    /** Apply state, keeping control focus and optionally transitioning to a spacing example. */
    function update(nextState, animateSpacing = false) {
      const previousState = state;
      state = nextState;
      position.value = String(Math.round(sliderFromPosition(state) * 100));
      pull.value = String(Math.round(state.clamps[state.selected].pull * 100));
      if (state === previousState && !spacingTransition) return;

      spacingTransition = animateSpacing && displayedState && !motionPreference.matches
        ? { start: displayedState, startTime: performance.now() }
        : null;
      for (let index = grips.childElementCount; index < state.clamps.length; index += 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = String(index + 1);
        button.setAttribute('aria-label', `Select gripper ${index + 1}`);
        button.addEventListener('click', () => update(selectClamp(state, index)));
        grips.append(button);
      }
      while (grips.childElementCount > state.clamps.length) grips.lastElementChild.remove();

      Array.from(grips.children).forEach((button, index) => {
        const pressed = String(index === state.selected);
        if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
      });
      setText(selected, String(state.selected + 1));
      add.setAttribute('aria-disabled', String(state.clamps.length >= maximumClamps));
      remove.setAttribute('aria-disabled', String(state.clamps.length <= minimumClamps));
      setText(suggest, state.savedArrangement ? 'Back to yours' : 'Try even spacing');
      if (!previousState || previousState.clamps !== state.clamps) {
        setText(result, sheetCondition(state.clamps));
      }
      if (previousState && (previousState.selected !== state.selected || previousState.clamps.length !== state.clamps.length)) {
        setText(announcement, `Gripper ${state.selected + 1} selected. ${state.clamps.length} grippers.`);
      }
      queueRender();
    }

    position.addEventListener('input', () => {
      const nextPosition = positionFromSlider(state, position.valueAsNumber / 100);
      update(changeClamp(state, { position: nextPosition }));
    });
    pull.addEventListener('input', () => update(changeClamp(state, { pull: pull.valueAsNumber / 100 })));
    add.addEventListener('click', () => {
      if (state.clamps.length < maximumClamps) update(addClamp(state));
    });
    remove.addEventListener('click', () => {
      if (state.clamps.length > minimumClamps) update(removeClamp(state));
    });
    suggest.addEventListener('click', () => update(toggleSolution(state), true));
    reset.addEventListener('click', () => update(createState()));
    canvas.addEventListener('click', (event) => {
      const bounds = canvas.getBoundingClientRect();
      const pointerX = event.clientX - bounds.left;
      const pointerY = event.clientY - bounds.top;
      let closestDistance = 22;
      let closestGrip = null;
      gripCenters.forEach((center, index) => {
        const distance = Math.hypot(center.x - pointerX, center.y - pointerY);
        if (distance <= closestDistance) {
          closestDistance = distance;
          closestGrip = index;
        }
      });
      if (closestGrip !== null) update(selectClamp(state, closestGrip));
    });

    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(queueRender).observe(canvas);
    }
    window.addEventListener('resize', queueRender);
    window.connectTrialSearch(scope, {
      current: () => state,
      dimensions: carbonSearchDimensions,
      propose: proposeCarbonSetting,
      loss: carbonLoss,
      snapshot,
      display: (arrangement) => update(arrangement)
    });
    update(createState());
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      addClamp,
      carbonLoss,
      carbonSearchDimensions,
      changeClamp,
      createFormingFigure,
      createState,
      edgeSlack,
      interpolateArrangement,
      meanSlack,
      perimeterPoint,
      positionFromSlider,
      proposeCarbonSetting,
      removeClamp,
      selectClamp,
      sheetCondition,
      sheetHeight,
      sliderFromPosition,
      toggleSolution,
    };
  }
  if (typeof window !== 'undefined') window.createFormingFigure = createFormingFigure;
  if (typeof document !== 'undefined') mountCarbonDemo();
}());
