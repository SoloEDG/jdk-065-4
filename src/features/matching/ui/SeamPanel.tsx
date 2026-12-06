import type { Tile } from '../../../shared/document';
import { seamReport } from '../model/report';
export function SeamPanel({tiles,marks,setMarks}:{tiles:Tile[];marks:boolean;setMarks:(v:boolean)=>void}) {
  const report=seamReport(tiles);
  return <section className="panel"><header><h2>边缘匹配</h2><span>共边长度核验</span></header><div className="panel-body">
    <dl className="readings"><div><dt>已接缝</dt><dd>{report.joinedLength.toFixed(2)}</dd></div><div><dt>生长前沿</dt><dd>{report.boundaryLength.toFixed(2)}</dd></div></dl>
    <label className="check"><input type="checkbox" checked={marks} onChange={e=>setMarks(e.target.checked)}/>显示接边方向标记</label>
    <p>同一条接缝使用同一组方向刻线。局部细分后，短边逐段覆盖原边。</p>
  </div></section>;
}
