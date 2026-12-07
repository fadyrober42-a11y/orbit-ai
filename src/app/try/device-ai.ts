type DeviceSession = { prompt: (text: string) => Promise<string>; destroy: () => void };
export type DeviceModel = {
  availability: () => Promise<string>;
  create: (options: {
    initialPrompts: { role: "system"; content: string }[];
    monitor: (monitor: EventTarget) => void;
  }) => Promise<DeviceSession>;
};

export function deviceModel() {
  return (globalThis as typeof globalThis & { LanguageModel?: DeviceModel }).LanguageModel;
}

export async function askOnDevice(messages: Array<{ role: string; content: string }>, progress: (label: string) => void) {
  const model = deviceModel();
  if (!model || await model.availability() === "unavailable") {
    throw new Error("On-device AI is unavailable in this browser. Use a supported desktop version of Chrome.");
  }
  const session = await model.create({
    initialPrompts: [{ role: "system", content: "You are Orbit, a helpful personal assistant. Answer the user's latest question using context from the conversation. You cannot perform actions outside this chat." }],
    monitor(monitor) {
      monitor.addEventListener("downloadprogress", (event) => {
        const amount = (event as ProgressEvent).loaded;
        if (typeof amount === "number" && amount <= 1) progress(`Downloading the AI model… ${Math.round(amount * 100)}%`);
      });
    },
  });
  try {
    progress("Orbit is thinking…");
    return await session.prompt(messages.slice(-5).map(({ role, content }) => `${role}: ${content.slice(0, 1200)}`).join("\n"));
  } finally {
    session.destroy();
  }
}
