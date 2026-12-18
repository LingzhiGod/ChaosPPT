import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";

for (const suite of ["study","preserve","timing","review","legibility","design","inputs","repeat","geometry","playback","offline","visual"]) {
  const file=fileURLToPath(new URL("./check-"+suite+".mjs",import.meta.url));
  const result=spawnSync(process.execPath,[file],{stdio:"inherit"});
  if (result.error) throw result.error;
  if (result.status!==0) process.exit(result.status ?? 1);
}
