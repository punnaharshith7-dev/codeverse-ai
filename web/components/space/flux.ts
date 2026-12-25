// A trefoil with a moving filament field on its surface. Normals follow the tube.
export const knotVertex = `
varying vec3 N,V;
varying vec2 tex;
uniform float t;
void main(){
 tex=uv;
 vec3 p=position+normal*(.032*sin(uv.x*75.398-t*2.+uv.y*6.283)+.038*cos(uv.y*18.849+uv.x*50.265-t));
 vec4 mv=modelViewMatrix*vec4(p,1.);
 N=normalize(normalMatrix*normal);
 V=-mv.xyz;
 gl_Position=projectionMatrix*mv;
}`
export const knotFragment = `
varying vec3 N,V;
varying vec2 tex;
uniform float t;
void main(){
 vec3 n=normalize(N),v=normalize(V);
 float u=tex.x*6.2831853;
 float a=tex.y*6.2831853+u*3.+sin(u*4.-t*.36)*.36+t*.28;
 float fil=pow(.5+.5*cos(64.*a+1.25*sin(11.*a-u*3.)+sin(9.*u+t)),6.);
 float wire=pow(.5+.5*sin(14.*a+sin(8.*u-t)),12.);
 float flow=pow(.5+.5*cos(4.*u-a-t*1.4),9.);
 float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
 float key=max(0.,dot(n,normalize(vec3(-.55,.8,.29))));
 float ref=pow(max(0.,dot(reflect(-v,n),normalize(vec3(-.42,.86,.38)))),5.);
 vec3 ink=mix(vec3(.22,.055,.91),vec3(.63,.38,1.),.5+.5*cos(3.*u-t*.27));
 vec3 rgb=ink*(.15+key*.5+fil*.55+wire*.56+flow*.39)+vec3(.72,.76,1.)*(ref*.68+rim*1.08+flow*fil+wire*key*.5);
 rgb+=vec3(.08,.32,.55)*pow(max(0.,dot(n,vec3(.8,-.48,.35))),3.);
 gl_FragColor=vec4(rgb,1.);
}`
