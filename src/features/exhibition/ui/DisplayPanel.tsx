import type { Appearance,Cut } from '../../../shared/document';
export function DisplayPanel({appearance,change,cut,setCut,scale,setScale,download,pending}:{appearance:Appearance;change:(v:Appearance)=>void;cut:Cut;setCut:(v:Cut)=>void;scale:number;setScale:(n:number)=>void;download:()=>void;pending:boolean}) {
  return <section className="panel"><header><h2>动态展示</h2><span>与画布共用图案</span></header><div className="panel-body">
    <div className="button-row"><button onClick={()=>change({...appearance,palette:appearance.palette==='mineral'?'night':'mineral'})}>切换{appearance.palette==='mineral'?'夜色':'矿物'}配色</button><label className="check"><input type="checkbox" checked={appearance.outlines} onChange={e=>change({...appearance,outlines:e.target.checked})}/>砖缝</label></div>
    <details><summary>导出区域</summary><div className="crop-grid">{(['x','y','width','height'] as const).map((key,i)=><label key={key}>{['左侧','顶部','宽度','高度'][i]}<input type="number" value={cut[key]} min={key==='width'||key==='height'?40:0} max="800" onChange={e=>setCut({...cut,[key]:+e.target.value})}/></label>)}</div></details>
    <label className="field">导出倍率<select value={scale} onChange={e=>setScale(+e.target.value)}><option value={2}>2×</option><option value={4}>4×</option></select></label>
    <button className="primary full" disabled={pending} onClick={download}>{pending?'正在生成…':'导出选区 PNG'} · {cut.width*scale} × {cut.height*scale}</button>
  </div></section>;
}
