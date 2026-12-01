// Run the model on the device. The network is used to retrieve model assets only.
const modelId = 'onnx-community/gemma-3-270m-it-ONNX';
const revision = '2dbbfdb1b59bd034eb959428c6a7da9dd7ea27f0';
let model;
let lastProgress = -1;

function loadModel() {
  if (!model) {
    model = import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.1/dist/transformers.min.js')
      .then(({ env, pipeline }) => {
        env.allowLocalModels = false;
        const ort = env.backends.onnx;
        ort.wasm.numThreads = 1;
        const wasmBase = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + ort.versions.web + '/dist/';
        ort.wasm.wasmPaths = {
          mjs: wasmBase + 'ort-wasm-simd-threaded.mjs',
          wasm: wasmBase + 'ort-wasm-simd-threaded.wasm',
        };
        return pipeline('text-generation', modelId, {
          device:'wasm', dtype:'q4', revision,
          progress_callback: ({status, file, progress}) => {
            if (status === 'progress' && file?.endsWith('.onnx_data') && Number.isFinite(progress)) {
              const percent = Math.round(progress);
              if (percent !== lastProgress) {
                lastProgress = percent;
                self.postMessage({ type:'progress', percent });
              }
            }
          },
        });
      })
      .catch(error => { model = undefined; throw error; });
  }
  return model;
}

const guidance = `You are SantéConnect product support. Reply in the user's language, briefly. Use the conversation context. Never diagnose, interpret test results, recommend medication or give individual medical or insurance advice. Seek a clinician for medical questions. Do not request details about patients or accounts. You have no private data or web access.
Facts: On Android, open Installer > APK Android. On iPhone, open Safari, choose Share and Add to Home Screen. Appointments, directory and insurance are live in Morocco. International visitors can use the fictional demo. Site access is possible as a guest. Human support: contact@vita-agro.com, WhatsApp +212647333456. If unsure about a feature, refer to support.`;

self.addEventListener('message', async ({data}) => {
  try {
    const generate = await loadModel();
    self.postMessage({type:'generating'});
    const messages = data.messages.map(({role, content}, index) => ({
      role, content: index === 0 ? guidance + '\n\nUser question: ' + content : content,
    }));
    const result = await generate(messages, {
      do_sample:false, max_new_tokens:32, return_full_text:false,
    });
    const generated = result[0]?.generated_text;
    const answer = Array.isArray(generated) ? generated.at(-1)?.content : generated;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('Empty model output');
    self.postMessage({type:'answer', answer:answer.trim().slice(0,1600)});
  } catch {
    self.postMessage({type:'error'});
  }
});
