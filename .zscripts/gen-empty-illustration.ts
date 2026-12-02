// One-off asset generator — the mobile empty-state character groups
// (image-generation skill, backend SDK path). Two SEPARATE images, figures
// ONLY: the speech bubble and the question mark are drawn as HTML overlays
// so the scene can place them exactly like the operator's reference mock.
// 1024x1024 squares; multiply-blend makes their white canvases vanish.
import ZAI from "z-ai-web-dev-sdk";
import fs from "fs";

const STYLE =
  "Flat corporate vector illustration on a pure white background, absolutely NO text, NO letters, NO words, NO numbers, NO speech bubble, NO floating icons, NO question mark. Soft rounded shapes, gentle gradients, color palette: navy 1B2B4B hair and trousers, vivid blue 2E62E9 accents, light blues 93C5FD and DBEAFE, white t-shirt, white sneakers. Clean minimal corporate illustration style, high quality, detailed. Figures fully inside the frame with small white margins, nothing cropped.";

const LEFT = `${STYLE} SCENE: a young woman with long wavy navy-black hair, white t-shirt, dark navy trousers, white sneakers, sitting on a white cube block, leaning forward with her chin resting on her hand, pensive pose; soft blue-green plant leaves behind her on the left edge; a blue magnifying glass leaning at the bottom left corner; a soft light blue elliptical ground shadow under the block.`;

const RIGHT = `${STYLE} SCENE: a young man with short navy-black hair, white t-shirt, dark navy trousers, white sneakers, standing and scratching the back of his head with one hand, confused expression, the other arm relaxed at his side; a soft light blue elliptical ground shadow under his feet; plain white background, no plants, no bushes, no props.`;

async function gen(zai, prompt, out) {
  const response = await zai.images.generations.create({
    prompt,
    size: "1024x1024",
  });
  const b64 = response.data?.[0]?.base64;
  if (!b64) throw new Error(`no image data returned for ${out}`);
  fs.writeFileSync(out, Buffer.from(b64, "base64"));
  console.log("saved", out, fs.statSync(out).size, "bytes");
}

async function main() {
  const zai = await ZAI.create();
  const dir = "./public/illustrations";
  fs.mkdirSync(dir, { recursive: true });
  await gen(zai, LEFT, `${dir}/empty-board-left.png`);
  await gen(zai, RIGHT, `${dir}/empty-board-right.png`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
