import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../../shared/types';

const tau=2*Math.PI;
const ink='#1d1920',dark='#251f26',mid='#332831',sheen='#403035';

// Fit the roots against the scalp, then sweep tapered locks through space.
// The UVs run along each lock so the fiber highlights follow the bends.
export function makeHair(woman:boolean){
  const parts:THREE.BufferGeometry[]=[];
  function tint(mesh:THREE.BufferGeometry,color:string){
    const c=new THREE.Color(color);
    const attr=new THREE.Float32BufferAttribute(new Float32Array(mesh.attributes.position.count*3),3);
    for(let i=0;i<attr.count;i++)attr.setXYZ(i,c.r,c.g,c.b);
    mesh.setAttribute('color',attr);
    parts.push(mesh);
  }
  function lock(points:Vec3[],width:number,color:string,steps=15){
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const g=new THREE.TubeGeometry(curve,steps,1,8,false);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<=steps;i++){
      const t=i/steps,center=curve.getPointAt(t);
      const r=width*(.004+Math.sin(t*Math.PI)**.53)*(1.19-.37*t);
      for(let j=0;j<=8;j++){
        const k=i*9+j;
        const ridge=1+.036*Math.cos(j*Math.PI*.75+t*2);
        p.setXYZ(k,center.x+(p.getX(k)-center.x)*r*ridge,
          center.y+(p.getY(k)-center.y)*r*ridge,center.z+(p.getZ(k)-center.z)*r*ridge*.86);
        uv.setXY(k,j/8,t);
      }
    }
    g.computeVertexNormals();tint(g,color);
  }

  const cap=new THREE.SphereGeometry(1,56,24,0,tau,0,Math.PI*.5);
  const {position:p,uv}=cap.attributes;
  for(let i=0;i<p.count;i++){
    const a=uv.getX(i)*tau,x=-Math.cos(a),z=Math.sin(a);
    const near=THREE.MathUtils.smoothstep(z,-.11,.57);
    const hairline=(woman?.704:.644)-.44*x*x+.018*Math.sin(7*x);
    const nape=woman?-.95:-.606+.377*x*x+.014*Math.sin(9*x);
    const edge=THREE.MathUtils.lerp(nape,hairline,near);
    const theta=Math.min(1,(1-uv.getY(i))*24/23)*Math.acos(edge),r=Math.sin(theta);
    const fade=THREE.MathUtils.smoothstep(uv.getY(i),0,.21);
    const rim=uv.getY(i)===0?.836:woman?1:.94+.06*fade;
    const wave=woman?0:(.026*Math.sin(12*a+4*theta)+.023*Math.sin(8*a-8*theta))*fade;
    p.setXYZ(i,x*r*(1.087+wave)*rim,(Math.cos(theta)*(woman?1.095:1.16)+wave)*rim,(z*r*(1.089+wave)-.068)*rim);
  }
  cap.computeVertexNormals();tint(cap,ink);

  if(woman){
    // Continuous underlayer behind the nape, with loose waves over it.
    tint(new THREE.SphereGeometry(1,24,16).scale(1.047,1.51,.53).translate(0,-.84,-.747),ink);
    for(let i=0;i<15;i++){
      const f=(i-7)/7,offset=.083*Math.sin(i*.8),depth=f*f;
      lock([[f*.247,1.026,-.148],[f*.61,.766,-.82+.244*depth],[f*.885,.329,-1.088+.385*depth],
        [f*.976,-.452,-1.154+.355*depth],[f*1.037+.048+offset*.53,-1.056,-1.212+.367*depth],
        [f*1.019-.073-offset*.32,-1.68,-1.153+.39*depth],
        [f*1.052+.044+offset*.87,-2.094+offset,-1.059+.25*depth],
        [f*1.08-.061-offset*.67,-2.547+.233*depth+offset,-1.084+.31*depth],
        [f*1.009+.073+offset*.41,-2.739+.308*depth+offset,-.949+.23*depth]],
        .185+.04*Math.cos(i*.53),[dark,mid,ink,dark][i%4],24);
    }
    for(const s of [-1,1]){
      // Separate curved roots leave a shallow, near-central part.
      for(let i=0;i<7;i++){
        const f=i/6;
        lock([[.013+s*.006,.711+.264*f+.135*Math.sin(Math.PI*f),.581-.851*f],
          [.013+s*.069,.806+.276*f+.085*Math.sin(Math.PI*f),.663-.906*f],
          [.013+s*.319,.801+.252*f+.08*Math.sin(Math.PI*f),.63-.962*f],
          [s*.678,.661+.154*f+.067*Math.sin(Math.PI*f),.517-.952*f],
          [s*.985,.31+.11*f,.271-.911*f],
          [s*1.046,-.139,-.149-.623*f],
          [s*.911,-.898,-.372-.484*f]],
          .117+.022*f,[mid,dark,sheen,dark][i%4],22);
      }
      // The two sweeps rise gently from the part, then sweep past the temples.
      lock([[.013,.684,.593],[.014+s*.078,.775,.673],[s*.361,.75,.675],
        [s*.701,.539,.584],[s*.944,.186,.34],[s*1.041,-.08,.037]],.095,mid,20);
      lock([[.013,.897,.258],[.014+s*.092,1.017,.294],[s*.39,.965,.378],
        [s*.768,.729,.274],[s*1.033,.292,.047],[s*1.005,-.134,-.114]],.105,dark,18);
      for(let i=0;i<6;i++){
        const f=i/5;
        lock([[s*.786,.613,-.299],[s*1.033,.204,-.219-.26*f],
          [s*(1.02+.145*f),-.366,-.185-.42*f],
          [s*(1.055+.117*f),-.934,-.017-.824*f],
          [s*(1.117+.165*f),-1.317,-.23-.585*f],
          [s*(1.102+.123*f),-1.81,-.588-.462*f],
          [s*(1.022+.16*f),-2.156,-.649-.337*f],
          [s*(1.238+.156*f),-2.478+.24*f,-.75-.331*f]],
          .15+.034*Math.sin(i),[ink,mid,dark][i%3],23);
      }
      // Face-framing strands turn behind the ears, keeping the studs visible.
      lock([[s*.62,.589,.585],[s*.841,.279,.47],[s*.94,-.016,.327],
        [s*.934,-.221,.223],[s*.96,-.358,.089],[s*.919,-.592,-.086]],.056,dark);
      // The larger loose curl falls over one shoulder as in the reference.
      lock([[s*1.033,-.361,-.121],[s*1.117,-.66,.051],
        [s*1.125,-.99,.166],[s*1.232,-1.282,-.184],[s*1.089,-1.529,-.473],
        [s*1.123,-1.798,-.65],[s*1.302,-2.07,-.685],[s*1.284,-2.284,-.842]],.093,mid,20);
      if(s<0)lock([[-.979,-.455,-.07],[-1.163,-.898,.393],[-1.232,-1.216,.54],
        [-1.08,-1.44,.808],[-1.164,-1.663,.854],[-1.206,-1.873,.83],
        [-.949,-2.146,.887],[-.92,-2.426,.897]],.091,mid,24);
      if(s<0)for(let i=0;i<4;i++){
        const f=i/3;
        lock([[-.99,-.203,-.142],[-1.047,-.55,.055],[-.929-.092*f,-.891,.369],
          [-.93-.115*f,-1.189,.75],[-.991-.16*f,-1.503,.907-.043*f],
          [-.839-.231*f,-1.87+.16*f,.977-.081*f],[-.904-.167*f,-2.22+.142*f,.947],
          [-.705-.265*f,-2.548+.317*f,.922]],.115+.027*f,i%2?mid:dark,24);
      }
    }
  }else{
    // Lift the front into a swept, tousled quiff, keeping the temples short.
    for(let j=0;j<10;j++){
      const t=(j-4.5)/4.5,h=.164*(1-t*t);
      lock([[t*.74-.077,.489-.24*t*t,.415-.235*t*t],
        [t*.803-.162,.758-.193*t*t,.651-.307*t*t],
        [t*.904-.063,1.014+h-.364*t*t+.053*Math.sin(j*2.613),.566-.267*t*t],
        [t*.899+.156,1.104+h-.409*t*t+.03*Math.sin(3*j),.196-.185*t*t],
        [t*.91+.161,1.044-.392*t*t,-.231-.105*t*t],
        [t*.838,.691-.25*t*t,-.797+.277*t*t]],
        .196+.028*Math.cos(j*2.2),[mid,ink,dark,mid][j%4],18);
    }
    // A broad wave connects the swept-up crown to the shorter temple curls.
    lock([[-.898,.303,.294],[-.792,.562,.482],[-.422,.74,.628],
      [-.013,.829,.685],[.332,.778,.714],[.654,.574,.578],[.833,.351,.314]],.162,ink,20);
    lock([[.274,.973,.609],[.462,.832,.733],[.67,.662,.697],
      [.878,.613,.498],[.986,.879,.252],[.749,.934,.24]],.118,mid,18);
    lock([[-.843,.573,.317],[-.623,.79,.684],[-.601,1.072,.53],[-.476,1.129,.304],[-.204,1.276,.143],[.184,1.147,.084]],.153,dark);
    // Soft curled tips at the forehead, each with a different arc.
    lock([[-.69,.53,.48],[-.569,.793,.741],[-.318,.779,.856],[-.039,.623,.898],[.148,.661,.827],[.175,.779,.696]],.111,mid);
    lock([[-.35,.876,.56],[-.058,.946,.771],[.208,.797,.911],[.426,.559,.8],[.421,.406,.73]],.097,dark);
    lock([[.196,.938,.636],[.495,1.086,.462],[.756,.914,.523],[.844,.641,.477],[.672,.49,.594]],.146,dark);
    lock([[-.926,.326,.245],[-.802,.572,.532],[-.815,.84,.394],[-.589,1.037,.257],[-.398,.895,.353]],.121,mid);
    for(const s of [-1,1]){
      for(let j=0;j<6;j++){
        const f=j/5;
        lock([[s*.623,.614-.438*f,.368],
          [s*.939,.674-.537*f,.357-.316*f],
          [s*(1.092+.051*Math.sin(j*2)),.496-.408*f,.024-.389*f],
          [s*1.024,.303-.465*f,-.357],
          [s*.809,.192-.587*f,-.65]],
          .136-.03*f,j%2?dark:mid);
      }
      lock([[s*.62,.63,.423],[s*.816,.442,.511],[s*.993,.377,.402],
        [s*1.124,.433,.265],[s*1.128,.548,.166]],.101,dark);
      lock([[s*.89,.357,.187],[s*1.064,.269,.048],[s*1.233,.356,.054],[s*1.205,.493,-.115]],.077,dark);
      lock([[s*.916,.27,.218],[s*.961,.13,.228],[s*.976,-.125,.193]],.091,ink);
    }
    for(let i=0;i<12;i++){
      const x=(i-5.5)/5.5;
      lock([[x*.797,.91-.31*x*x,-.334],[x*.963,.742-.297*x*x,-.807+.408*x*x],
        [x*.917+.076,.227,-1.096+.396*x*x],[x*.919-.041,-.069,-1.024+.438*x*x],
        [x*.83,-.351+.097*x*x,-1+.528*x*x],[x*.692,-.61+.234*x*x,-.719+.204*x*x]],.189,i%2?ink:dark);
    }
  }
  return mergeGeometries(parts);
}

