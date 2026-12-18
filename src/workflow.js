import {readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {z} from "zod";
import {safeFile} from "./project.js";
import {strictPreserve} from "./source-diff.js";

const task=z.enum(["create","beautify","redesign","reconstruct","adapt"]);
const config=z.strictObject({
  task,
  preserve:z.strictObject(Object.fromEntries(Object.keys(strictPreserve).map(k=>[k,z.boolean().optional()]))).optional(),
  theme:z.strictObject({
    policy:z.enum(["auto","single","section","free"]).optional(),
    boundaries:z.array(z.string().min(1)).optional(),
    variants:z.array(z.string().min(1)).optional(),
    palette:z.array(z.string().regex(/^#?[0-9a-f]{6}$/i)).optional()
  }).optional()
});

const intent={
  create:"Plan relationships, compare difficult compositions, then expand.",
  beautify:"Keep the source slide structure. Work on a copy, then compare it against the original.",
  redesign:"Study source assets, plan what to preserve and redesign representative slides first.",
  reconstruct:"Match references, object placement and layers before adjusting for real content.",
  adapt:"Record audience, delivery constraints and required preservation before rearranging."
};
export function capabilities(mode){
  if(mode!==undefined) task.parse(mode);
  const source=!mode||["redesign","beautify","adapt","reconstruct"].includes(mode);
  return {ok:true,task:mode,tasks:mode?undefined:task.options,intent:mode?intent[mode]:intent,
    ...(source?{source:{study:"study SOURCE.pptx --out NEW_DIR --json",
      coverage:["nested transforms","tables","chart caches","crops","SVG","notes","effect targets","motion paths","representative pages"],
      limitations:["no master inheritance","no external workbook evaluation","no Office playback"],
      nativePatch:false,compare:"verify RESULT.pptx --original SOURCE.pptx --json",
      strictDefaults:strictPreserve}}:{}),
    design:["DSL","JSON","HTML","components","layered assets","native motion"],
    workflow:["init PROJECT --source dsl --visual --task "+(mode||"create"),
      "render PROJECT --boards --json","playback PROJECT --json",
      "export PROJECT --format pptx --summary"+(mode==="beautify"?" --original SOURCE.pptx":""),
      "verify PROJECT --json"+(mode==="beautify"?" --original SOURCE.pptx":"")],policyFile:"workflow.json"};
}
export async function initWorkflow(root,mode){
  const value=config.parse({task:mode,theme:{policy:"auto"},
    ...(mode==="beautify"?{preserve:strictPreserve}:{})});
  await writeFile(path.join(root,"workflow.json"),JSON.stringify(value,null,2)+"\n",{flag:"wx"});
}
export async function workflow(root){
  try{
    const source=await readFile(await safeFile(root,"workflow.json"),"utf8");
    return config.parse(JSON.parse(source.replace(/^\uFEFF/,"")));
  }catch(e){if(e.code==="ENOENT")return {};throw e;}
}

export function protection(plan,original){
  const active=plan.task==="beautify"||Object.values(plan.preserve??{}).some(Boolean);
  if(!original&&active) throw Error("Protected delivery needs --original SOURCE.pptx");
  if(!original) return;
  return {...(plan.task==="beautify"||!plan.preserve?strictPreserve:{}),...plan.preserve};
}
