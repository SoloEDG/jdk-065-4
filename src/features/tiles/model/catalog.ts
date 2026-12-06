import type { Kind } from '../../../shared/document';
export const catalog: Record<Kind,{name:string;angle:string;color:string;description:string}> = {
  slender:{name:'锐角黄金砖',angle:'36° / 72° / 72°',color:'#e7a263',description:'细长的黄金三角形'},
  broad:{name:'钝角黄金砖',angle:'108° / 36° / 36°',color:'#3a929d',description:'展开的黄金三角形'},
};
