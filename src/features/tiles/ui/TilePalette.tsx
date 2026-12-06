import type { Kind } from '../../../shared/document';
import { catalog } from '../model/catalog';

export function TilePalette({kind,choose,counts}:{kind:Kind;choose:(k:Kind)=>void;counts:Record<Kind,number>}) {
  return <section className="panel palette"><header><h2>几何砖片</h2><span>两种黄金三角形</span></header>
    <div className="tile-choices">{(['slender','broad'] as Kind[]).map(k=><button className={kind===k?'chosen':''} key={k} onClick={()=>choose(k)} aria-pressed={kind===k}>
      <svg viewBox="0 0 100 70" aria-hidden="true"><path d={k==='slender'?'M50 7 L82 62 L18 62 Z':'M9 57 L50 27 L91 57 Z'} fill={catalog[k].color}/><path d={k==='slender'?'M50 7 L82 62 L18 62 Z':'M9 57 L50 27 L91 57 Z'} fill="none" stroke="#263d46" strokeWidth="1.5"/></svg>
      <strong>{catalog[k].name}</strong><small>{catalog[k].angle}</small><span>可接入 {counts[k]} 块</span>
    </button>)}</div></section>;
}
