// One-off asset editor — remove the stray baked-in question mark from the
// left character illustration (image-edit skill, backend SDK path; the CLI
// cannot pass local files, so the image rides as a base64 data URL).
import ZAI from "z-ai-web-dev-sdk";
import fs from "fs";

async function main() {
  const src = process.argv[2];
  const out = process.argv[3];
  const prompt = process.argv[4];
  if (!src || !out || !prompt) throw new Error("usage: bun edit-image.ts <src> <out> <prompt>");
  const dataUrl = `data:image/png;base64,${fs.readFileSync(src).toString("base64")}`;
  const zai = await ZAI.create();
  const response = await zai.images.generations.edit({
    prompt,
    images: [{ url: dataUrl }],
    size: "1024x1024",
  });
  const b64 = response.data?.[0]?.base64;
  if (!b64) throw new Error("no image data returned");
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  console.log("saved", out, fs.statSync(out).size, "bytes");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
