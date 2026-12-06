import type { Tile } from '../../../shared/document';
import { TileFacts } from '../../tiles';
export function ReplacementPanel({tile,refine,coarsen}:{tile:Tile|null;refine:()=>void;coarsen:()=>void}) {
  return <section className="panel"><header><h2>局部替换</h2><span>保持外边界</span></header><div className="panel-body">
    <TileFacts tile={tile}/><div className="button-row"><button onClick={refine} disabled={!tile}>黄金细分</button><button onClick={coarsen} disabled={!tile}>回并原砖</button></div>
  </div></section>;
}
