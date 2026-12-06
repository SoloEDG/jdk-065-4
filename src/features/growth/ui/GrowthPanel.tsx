export function GrowthPanel({generation,count,total,add,fill,reset,setGeneration}:{generation:number;count:number;total:number;add:()=>void;fill:()=>void;reset:()=>void;setGeneration:(g:number)=>void}) {
  return <section className="panel"><header><h2>图案生长</h2><span>{count} / {total} 块</span></header><div className="panel-body">
    <label className="field">基础细分层级<select value={generation} onChange={e=>setGeneration(+e.target.value)}><option value={2}>二级 · 50 块</option><option value={3}>三级 · 130 块</option><option value={4}>四级 · 340 块</option></select></label>
    <div className="button-row"><button className="primary" onClick={add}>接入选中砖型</button><button onClick={fill}>补全前沿</button></div>
    <button className="link-button" onClick={reset}>从中心重新生长</button>
  </div></section>;
}
