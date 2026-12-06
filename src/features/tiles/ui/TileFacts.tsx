import type { Tile } from '../../../shared/document';
import { area } from '../../../shared/geometry';
import { catalog } from '../model/catalog';
export function TileFacts({tile}:{tile:Tile|null}) {
  return <dl className="tile-facts"><dt>当前砖片</dt><dd>{tile?catalog[tile.kind].name:'点击图案选择'}</dd><dt>细分深度</dt><dd>{tile?tile.depth:'—'}</dd><dt>面积</dt><dd>{tile?area(tile).toFixed(4):'—'}</dd></dl>;
}
