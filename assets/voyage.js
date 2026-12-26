// A single surface becomes the sea, an engineering grid and a model's search landscape.
(function () {
  'use strict';
  const gallery = document.querySelector('.featured-work');
  const canvas = gallery.querySelector('.sea');
  const context = canvas.getContext('2d');
  if (!context) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sceneWidth = 1000;
  const sceneHeight = 428;
  const rows = 32;
  const columns = 96;
  let visible = false;
  let timer;
  let startTime;
  let lastFrameTime = 0;
  const speed = Number(gallery.dataset.speed);
  // Paint the selected surface on the first frame, before the visibility observer runs.
  let chapter = gallery.dataset.chapter;
  let surfaceMix = Number(chapter === 'featured-research');
  let machineMix = Number(chapter === 'featured-systems');
  // The travelling swell is sampled once per point for both directions of the mesh.
  const heights = new Float32Array((rows+1) * (columns+1));
  const step = sceneWidth / columns;
  const peakColumn = 57;
  const peakRow = 10;

  /** Cache the two hills and saddle. Their fixed shape keeps the chosen trial on the summit. */
  function landscapeHeight(column, row) {
    const crest = Math.exp(-(((column-peakColumn)/14)**2 + ((row-peakRow)/9)**2));
    const shoulder = Math.exp(-(((column-27)/12)**2 + ((row-18)/7.5)**2));
    const valley = Math.exp(-(((column-43)/9)**2 + ((row-20)/6)**2));
    return 149 * crest + 96 * shoulder - 45 * valley;
  }
  const landscape = Float32Array.from(heights, (_, index) =>
    landscapeHeight(index % (columns+1), Math.floor(index/(columns+1))));

  /** Draw a single frame in logical coordinates, independent of screen pixel density. */
  function drawSurface(seconds) {
    context.clearRect(0,0,sceneWidth,sceneHeight);
    const oceanMix = 1 - machineMix - surfaceMix;
    const crestColour = surfaceMix > .6 ? '188,250,177' : '72,222,210';
    const swell = seconds * .94;
    for (let row=0; row<=rows; row++) {
      const start = row*(columns+1);
      const depth = row / rows;
      const base = 287 + 133*depth**1.5 + surfaceMix*(depth*58-78);
      context.beginPath();
      for (let column=0; column<=columns; column++) {
        const horizontal = column * step;
        const ripple = Math.sin(column*.23 - depth*8 + swell) * (5+13*depth)
          + Math.cos(column*.112 + depth*5 - swell*.65) * (3+12*depth)
          + Math.sin(column*.48 + row*.32 - swell*1.6) * 2.4;
        const height = base + oceanMix*ripple - surfaceMix*landscape[start+column];
        heights[start+column] = height;
        context.lineTo(horizontal,height);
      }
      context.strokeStyle='rgba('+crestColour+','+(.27+.5*(1-depth)+.16*Math.sin(row*1.4-swell))+')';
      context.lineWidth = row%5 === 0 ? 1.65 : .9;
      context.stroke();
    }
    context.beginPath();
    for(let column=0; column<=columns; column+=2){
      for(let row=0; row<=rows; row++){
        const height=heights[row*(columns+1)+column];
        if(row===0) context.moveTo(column*step,height);
        else context.lineTo(column*step,height);
      }
    }
    context.lineWidth=.85;
    context.strokeStyle='rgba(117,229,216,'+(.22+surfaceMix*.26+machineMix*.16)+')';
    context.stroke();
    // Fixed, sparse samples show what the surface represents without chart axes.
    context.fillStyle='rgba(201,255,207,'+(.68+.3*surfaceMix)+')';
    for(let row=2; row<rows; row+=6) {
      for(let column=6+row%5; column<columns; column+=9){
        context.beginPath();
        context.arc(column*step,heights[row*(columns+1)+column],1.7,0,Math.PI*2);
        context.fill();
      }
    }
    if (surfaceMix>.12) drawSelection(seconds);
  }

  /** Highlight the proposed experiment on the surface when the machine learning chapter is visible. */
  function drawSelection(seconds) {
    const selectedHeight = heights[peakRow*(columns+1)+peakColumn];
    const centre = peakColumn*step;
    context.save();
    context.globalAlpha = surfaceMix;
    context.fillStyle = '#d8ff8b';
    context.strokeStyle = '#d8ff8b';
    context.beginPath();
    context.arc(centre,selectedHeight,7,0,Math.PI*2);
    context.fill();
    context.beginPath();
    context.arc(centre,selectedHeight,16+3*Math.sin(seconds*2),0,Math.PI*2);
    context.lineWidth=1.5;
    context.stroke();
    // Keep the marker alone when a label would be too small to read.
    if (canvas.clientWidth < 457) {
      context.restore();
      return;
    }
    context.beginPath();
    context.moveTo(centre+14,selectedHeight-14);
    context.lineTo(centre+45,selectedHeight-45);
    context.lineTo(centre+248,selectedHeight-45);
    context.stroke();
    context.font='500 25px "Segoe UI",sans-serif';
    context.fillText('Next experiment',centre+49,selectedHeight-55);
    context.restore();
  }

  /** Use a capped pixel ratio to avoid excessive GPU work on high-density phones. */
  function sizeSurface() {
    const density = Math.min(2,window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth*density);
    canvas.height = Math.round(canvas.clientHeight*density);
    context.setTransform(canvas.width/sceneWidth,0,0,canvas.height/sceneHeight,0,0);
    drawSurface(0);
  }

  /** Interpolate the same surface between chapters at a maximum of 24 frames per second. */
  function frame() {
    const now = performance.now();
    const elapsed = Math.min(100,now-lastFrameTime);
    lastFrameTime = now;
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed * speed / 235);
    surfaceMix += ((chapter === 'featured-research' ? 1 : 0)-surfaceMix)*blend;
    machineMix += ((chapter === 'featured-systems' ? 1 : 0)-machineMix)*blend;
    drawSurface(reducedMotion.matches ? 0 : (now-startTime)*speed/1000);
    if(!reducedMotion.matches && visible && !document.hidden) timer = window.setTimeout(frame,1000/24);
  }

  /** Stop the drawing clock entirely in background tabs and off screen. */
  function synchronize() {
    window.clearTimeout(timer);
    chapter = gallery.dataset.chapter;
    startTime ??= performance.now();
    if(visible && !document.hidden) frame();
  }
  sizeSurface();
  if (typeof ResizeObserver === 'function') new ResizeObserver(sizeSurface).observe(canvas);
  else window.addEventListener('resize',sizeSurface);
  gallery.addEventListener('feature-change',synchronize);
  reducedMotion.addEventListener('change',synchronize);
  document.addEventListener('visibilitychange',synchronize);
  if('IntersectionObserver' in window){
    new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;
      synchronize();
    }).observe(gallery);
  } else {
    visible=true;
    synchronize();
  }
}());
