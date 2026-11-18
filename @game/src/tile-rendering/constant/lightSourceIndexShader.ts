// Cursor: first cell word (-1 means full loop), next word, remaining signed bit pattern.
// Clearing the least set bit preserves global source order across all 32-bit words.
export const lightSourceIndexShader = `fn nextLightIndex(cursor:ptr<function,vec3<i32>>,indices:texture_2d<f32>,candidate:i32,grid:vec4<f32>)->i32 {
  if((*cursor).x<0){return candidate;}
  var mask=bitcast<u32>((*cursor).z);
  loop {
   if(mask!=0u){break;}
   if((*cursor).y>=i32(grid.y)){return -1;}
   let word=(*cursor).x+(*cursor).y;(*cursor).y+=1;
   let bytes=vec4<u32>(round(textureLoad(indices,vec2<i32>(word%i32(grid.z),word/i32(grid.z)),0)*255.0));
   mask=bytes.x|(bytes.y<<8u)|(bytes.z<<16u)|(bytes.w<<24u);
  }
  let index=((*cursor).y-1)*32+i32(firstTrailingBit(mask));
  (*cursor).z=bitcast<i32>(mask&(mask-1u));return index;
}
fn beginLightIndex(point:vec2<f32>,bounds:vec4<f32>,grid:vec4<f32>)->vec3<i32>{
 var cursor=vec3<i32>(-1,0,0);
 if(grid.w>0.5){let cell=vec2<i32>(floor((point-bounds.xy)/bounds.z));
  if(all(cell>=vec2<i32>(0))&&cell.x<i32(bounds.w)&&cell.y<i32(grid.x)){cursor.x=(cell.y*i32(bounds.w)+cell.x)*i32(grid.y);}
 }
 return cursor;
}`;
