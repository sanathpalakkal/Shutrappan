import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { seeded } from './SceneObjects';

const tau=Math.PI*2;

// A tile of octave noise supplies cloud, lunar and ripple detail without a
// per-pixel noise loop. The second channel contains finer surface detail.
export function noiseTile() {
  const size=256, data=new Uint8Array(size*size*4);
  const samples=Float32Array.from({length:size*size},(_,i)=>seeded(i));
  function noise(x:number,y:number,n:number) {
    const u=Math.floor(x),v=Math.floor(y);
    const f=x-u,g=y-v;
    const at=(i:number,j:number)=>samples[(i%n)+size*(j%n)];
    const mix=THREE.MathUtils.lerp;
    return mix(mix(at(u,v),at(u+1,v),f),mix(at(u,v+1),at(u+1,v+1),f),g);
  }
  for(let i=0;i<samples.length;i++){
    let value=0;
    for(let n=8;n<=size;n*=2)value+=noise((i%size)*n/size,Math.floor(i/size)*n/size,n)*4/n;
    data[4*i]=value*255;
    data[4*i+1]=samples[i]*255;
    data[4*i+2]=Math.floor(255*noise((i%size)/4,Math.floor(i/size)/4,64));
    data[4*i+3]=255;
  }
  const tex=new THREE.DataTexture(data,size,size);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.needsUpdate=true;
  return tex;
}

export const skyFragment=`
  uniform sampler2D grain;
  varying vec3 vDirection;
  void main(){
    vec3 p=normalize(vDirection);
    float h=max(p.y,0.);
    float d=length(p-normalize(vec3(-.285,.145,-1.)));
    vec3 horizon=mix(vec3(.88,.44,.47),vec3(1.,.69,.49),exp(-d*2.4));
    vec3 col=mix(horizon,vec3(.345,.335,.555),smoothstep(.018,.21,h));
    col=mix(col,vec3(.043,.088,.21),smoothstep(.14,.46,h));
    col=mix(col,vec3(.012,.025,.085),smoothstep(.35,.84,h));
    vec2 uv=p.xz/(h+.06)*vec2(.20,.39);
    vec2 n=texture2D(grain,uv).rb;
    float wisp=texture2D(grain,uv*2.13+.2*n.x).r;
    float cloud=smoothstep(.47,.72,n.x*.76+wisp*.24+.03*n.y);
    col=mix(col,mix(vec3(.96,.615,.53),vec3(.41,.45,.66),smoothstep(.06,.29,h)),
      cloud*.51*(1.-smoothstep(.16,.46,h)));
    col+=vec3(.44,.286,.133)*(exp(-10.*d)*.8+exp(-42.*d));
    float mare=texture2D(grain,p.xy*6.).r;
    col=mix(col,vec3(1.,.943,.79)-smoothstep(.45,.83,mare)*vec3(.067,.094,.13),
      1.-smoothstep(.027,.029,d));
    gl_FragColor=vec4(col,1.);
  }`;

// Separate undulating ridges retain parallax from the entrance to the bench.
// Distant colors already include atmospheric scattering, independent of fog.
function panorama(){
  const pos:number[]=[],colors:number[]=[],indices:number[]=[],points:number[]=[],tints:number[]=[];
  const bands=[
    [85,10.2,'#df8d82','#966d88'],[69,7.6,'#a37688','#59587c'],
    [53,4.7,'#675272','#303f63'],[43,2.65,'#323753','#14243e']
  ] as const;
  const windows=new Uint8Array(512*4);
  for(const [layer,[radius,height,low,high]] of bands.entries()){
    const count=layer===3?3200:820;
    const start=pos.length/3;
    const bottom=new THREE.Color(low),top=new THREE.Color(high);
    for(let i=0;i<=count;i++){
      const a=(i/count-.5)*tau,x=Math.sin(a),z=-Math.cos(a);
      const k=layer*43,shore=layer===3;
      const h=height*(1+.24*Math.sin(7*a+k)+.135*Math.sin(17*a+k*.47)
        +.092*Math.sin(34*a-k)+.046*Math.sin(59*a+k)+.039*seeded(i+k)
        -.38*Math.exp(-((a+.22)**2)*12))+(shore?seeded(i)*.47:0);
      const r=radius+Math.cos(6*a+k)*3;
      pos.push(r*x,-1,r*z,(r+3)*x,h,(r+3)*z);
      colors.push(...bottom.toArray(),...top.toArray());
      const j=start+i*2;
      if(i<count)indices.push(j,j+1,j+3,j,j+3,j+2);
      if(shore&&Math.abs(a)<1.26&&seeded(i+123)>.72+.235*Math.cos(a*27)){
        const y=.19+seeded(i+11)**2*(h*.55),dist=r-1;
        points.push(dist*x,y,dist*z);
        const c=new THREE.Color(i%5?'#ffc07b':'#ffedd3').multiplyScalar(.45+seeded(i+34));
        tints.push(...c.toArray());
        const index=Math.round((dist*x/100+.5)*511)*4;
        windows[index]=150+seeded(i)*105;windows[index+3]=255;
      }
    }
  }
  const hills=new THREE.BufferGeometry();
  hills.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  hills.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  hills.setIndex(indices);
  const lights=new THREE.BufferGeometry();
  lights.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  lights.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
  const shimmer=new THREE.DataTexture(windows,512,1);
  shimmer.magFilter=shimmer.minFilter=THREE.LinearFilter;shimmer.needsUpdate=true;
  return {hills,lights,shimmer};
}

const reflection=`
  varying vec3 wp;
  uniform float time;
  uniform sampler2D grain,shimmer;
  void main(){
    vec3 ray=normalize(wp-cameraPosition);
    vec2 q=wp.xz;
    vec2 a=texture2D(grain,q*vec2(.023,.092)+vec2(.006,-.031)*time,-2.).rb-.5;
    vec2 b=texture2D(grain,q*vec2(.055,.19)+vec2(-.008,.029)*time+a.x*.035,-2.).rb-.5;
    float ripple=a.x+.52*b.x+.23*a.y+.15*b.y+.12*sin(q.x*5.6+q.y*10.+time+a.y*6.);
    float fres=clamp(1.+ray.y*3.+ripple*.43,0.,1.);
    vec3 col=mix(vec3(.034,.098,.168),vec3(.219,.242,.395),fres);
    col=mix(col,vec3(.63,.375,.465),.46*smoothstep(.65,1.,fres+.22*ripple));
    col+=vec3(.16,.11,.17)*ripple;
    float dx=ray.x-.285*ray.z;
    float path=exp(-abs(dx+ripple*.17)*17.);
    float flicker=smoothstep(.08,.42,ripple);
    col+=vec3(1.,.76,.43)*path*(.13+1.08*flicker);
    float source=cameraPosition.x+ray.x*(-42.-cameraPosition.z)/min(ray.z,-.08);
    float light=texture2D(shimmer,vec2(.5+(source+ripple*1.83)/100.,.5)).r;
    col+=vec3(.99,.51,.17)*light*(.11+flicker)*smoothstep(18.,42.,-q.y);
    gl_FragColor=vec4(col,1.);
  }`;

export const Lakeside=memo(function Lakeside({still,noise}:{still:boolean;noise:THREE.Texture}){
  const {hills,lights,shimmer}=useMemo(panorama,[]);
  const uniforms=useMemo(()=>({time:{value:0},grain:{value:noise},shimmer:{value:shimmer}}),[noise,shimmer]);
  const water=useRef<THREE.ShaderMaterial>(null);
  useEffect(()=>()=>shimmer.dispose(),[shimmer]);
  useFrame(({clock})=>{if(water.current)water.current.uniforms.time.value=still?0:clock.elapsedTime;});
  return <>
    <mesh geometry={hills}><meshBasicMaterial vertexColors side={THREE.DoubleSide} fog={false} toneMapped={false}/></mesh>
    <points geometry={lights}>
      <shaderMaterial vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending}
        vertexShader={`varying vec3 tint;void main(){
          tint=color;vec4 v=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*v;gl_PointSize=clamp(240./-v.z,2.,9.);
        }`}
        fragmentShader={`varying vec3 tint;void main(){
          vec2 p=gl_PointCoord-.5;float d=dot(p,p);
          gl_FragColor=vec4(sqrt(tint),.8*exp(-84.*d)+.23*exp(-12.*d));
        }`}/>
    </points>
    <mesh position={[0,-.075,-40]} rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[110,51.6]}/>
      <shaderMaterial ref={water} uniforms={uniforms}
        vertexShader={`varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`}
        fragmentShader={reflection}/>
    </mesh>
  </>;
});

