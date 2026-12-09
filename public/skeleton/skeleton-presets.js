/* Shared compositions: pages provide parameters, not bespoke skeleton HTML. */
(function(global){
 const presets={
  "public-card-grid":{preset:"card-grid",count:6,titleLines:1},
  "studio-queue":{preset:"queue",count:4},
  "media-grid":{preset:"card-grid",count:8,titleLines:1,meta:false},
  "revision-list":{preset:"queue",count:3}
 };
 global.JASkeletonPresets=Object.freeze(presets);
})(window);
