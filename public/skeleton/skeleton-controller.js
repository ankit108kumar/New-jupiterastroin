/* Shared loading-state transitions: never replace visible content during background refresh. */
(function(global){
 function show(target,preset,options={}){const node=typeof target==="string"?document.querySelector(target):target;if(!node)return;if(options.state==="refreshing"&&node.childElementCount)return;if(options.state==="cached-loading"&&node.childElementCount)return;const config=Object.assign({},global.JASkeletonPresets?.[preset]||{},options.config||{});global.JASkeleton.render(node,config);}
 function finish(target){global.JASkeleton?.clear(target);}
 function fail(target,message){const node=typeof target==="string"?document.querySelector(target):target;if(!node)return;finish(node);if(message)node.dataset.loadingError=message;}
 global.JASkeletonController={show,finish,fail};
})(window);
