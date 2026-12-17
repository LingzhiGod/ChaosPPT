import { compileTimeline, normalizeTransition } from "../motion/contract.js";

function check(page, id, ok, message) {
  if (!ok) throw Error("Design mismatch " + page.slide.id + "/" + id + " · " + message);
}

function ordered(page, parent) {
  return (page.children.get(parent) || []).flatMap(n => [n, ...ordered(page, n.id)]);
}

// Check the plan independently of the DOM collector, including click groups.
export function auditMotion(page, plan, mode = "native") {
  const active = mode !== "static";
  const nodes = active ? ordered(page) : [];
  const actions = compileTimeline(nodes.flatMap(n =>
    (n.motion || []).map(motion => ({controlId:n.id, motion})))).events;
  const transition = normalizeTransition(active ? page.slide.transition : undefined);
  check(page,"transition",plan?.transition?.effect === transition.effect &&
    plan.transition.durationMs === transition.durationMs, "transition changed");
  check(page,"timeline",actions.length === plan.events.length,"effect count changed");
  for (const [i,a] of actions.entries()) {
    const b = plan.events[i];
    for (const k of ["controlId","effect","direction","durationMs","delayMs","trigger","order","step","startMs"])
      check(page,a.controlId,a[k] === b[k],"effect " + (i+1) + " " + k + " changed");
  }
  const shared = nodes.filter(n=>n.shared);
  check(page,"shared",shared.length===plan.shared.length,"shared count changed");
  for (const n of shared)
    check(page,n.id,plan.shared.some(s=>s.controlId===n.id && s.key===n.shared),"shared key changed");
}

const compact = s => s.replace(/\s+/gu," ").trim();
const angle = degrees => ((degrees || 0)%360+360)%360;

// The file verifier checks this measured scene against the serialized native
// objects. This earlier check also catches errors introduced before measurement.
export function auditScene(design, scene, mode) {
  const page = design.pages.get(scene.slideId);
  const index = design.deck.slides.indexOf(page.slide);
  const exposed = new Set(scene.summary.ungroupedForMotion);
  const objects = new Map([...scene.nodes,...scene.groups].map(n=>[n.controlId,n]));
  const rotations = [];
  function inspect(parent, children) {
    const expand = n => exposed.has(n.id) && n.kind==="group"
      ? page.children.get(n.id).flatMap(expand) : [n];
    const expected = (page.children.get(parent) || []).flatMap(expand);
    const missing = expected.filter(n=>!objects.has(n.id)).map(n=>n.id);
    check(page,parent || "root",!missing.length,"missing " + missing.join(", "));
    check(page,parent || "root",expected.length === children.length,"child count changed");
    for (const [i,n] of expected.entries()) {
      const item = objects.get(n.id);
      const test = (ok,message)=>check(page,n.id,ok,message);
      test(item.objectName === children[i],"stacking order or parent changed");
      if (n.kind === "group") {
        test(Array.isArray(item.children),"lost native group");
        inspect(n.id,item.children);
        continue;
      }
      const type = n.file || n.paint?.mode==="local-image" ? "image" : n.kind==="text" ? "richtext" : "shape";
      test(item.type === type,"expected " + type + ", got " + item.type);
      if (type==="richtext") {
        const label = n.text.replaceAll("{{page}}",String(index+1))
          .replaceAll("{{total}}",String(design.deck.slides.length));
        test(compact(item.text)===compact(label),"text changed");
      }
      if (type==="image") {
        if (item.picture?.source) test(item.picture.source===n.file,"source changed");
        if (n.kind==="artwork") test(item.picture?.alt===n.text,"artwork label changed");
      }
      const delta = Math.abs(angle(n.rotate)-angle(item.rotation));
      test(Math.min(delta,360-delta)<.01,"rotation changed");
      if (item.rotation) rotations.push({id:n.id,degrees:item.rotation});
      for (const [j,k] of ["x","y","width","height"].entries())
        test(Math.abs(n.box[j]-item.bounds[k])<.5,"unexpected " + k);
    }
  }
  inspect(undefined,scene.roots);
  auditMotion(page,scene.motion,mode);
  const { transition, events, shared } = scene.motion;
  return {
    designed:page.nodes.length, native:objects.size, motionMode:mode,
    rotations, transition,
    shared:shared.map(({controlId,key,nativeName})=>({controlId,key,nativeName})),
    timeline:events.map(({controlId,effect,direction,trigger,step,startMs,durationMs})=>
      ({controlId,effect,direction,trigger,step,startMs,durationMs})),
  };
}
