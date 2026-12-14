// Environment-neutral pool: supply a browser Worker or node:worker_threads Worker.
export class TournamentWorkerPool{
  constructor({size=1,createWorker,init={},timeoutMs=120000}){this.size=size;this.createWorker=createWorker;this.init=init;this.timeoutMs=timeoutMs;this.queue=[];this.slots=[];this.sequence=0;this.closed=false;for(let i=0;i<size;i++)this.addWorker();}
  addWorker(){const worker=this.createWorker(),slot={worker,job:null,ready:false};this.slots.push(slot);
    const receive=data=>{if(data.type==='ready'){clearTimeout(slot.readyTimer);slot.ready=true;this.dispatch();return;}const job=slot.job;if(!job||data.jobId!==job.id)return;if(data.type==='progress'){job.onProgress?.(data.progress);return;}clearTimeout(job.timer);slot.job=null;if(data.error)job.reject(Error(data.error));else job.resolve(data.result);this.dispatch();};
    const failed=error=>this.close(Error('Tournament worker failed: '+(error.message||error)));
    if(typeof worker.on==='function'){worker.on('message',receive);worker.on('error',failed);worker.on('messageerror',failed);worker.on('exit',code=>{if(!this.closed)failed(Error('Unexpected worker exit '+code));});}else{worker.addEventListener('message',e=>receive(e.data));worker.addEventListener('error',failed);worker.addEventListener('messageerror',failed);}
    slot.readyTimer=setTimeout(()=>this.close(Error('Tournament worker did not initialize.')),30000);worker.postMessage({type:'init',...this.init});
  }
  run(payload,onProgress){if(this.closed)return Promise.reject(Error('Worker pool is closed.'));return new Promise((resolve,reject)=>{this.queue.push({id:++this.sequence,payload,onProgress,resolve,reject});this.dispatch();});}
  dispatch(){if(this.closed)return;for(const slot of this.slots){if(!slot.ready||slot.job||!this.queue.length)continue;const job=this.queue.shift();slot.job=job;job.timer=setTimeout(()=>this.close(Error('A set exceeded the worker time limit. No winner was awarded.')),this.timeoutMs);slot.worker.postMessage({type:'job',jobId:job.id,...job.payload});}}
  close(error=Error('Tournament execution cancelled.')){if(this.closed)return;this.closed=true;for(const slot of this.slots){clearTimeout(slot.readyTimer);slot.worker.terminate();if(slot.job){clearTimeout(slot.job.timer);slot.job.reject(error);slot.job=null;}}for(const job of this.queue)job.reject(error);this.queue=[];}
}
