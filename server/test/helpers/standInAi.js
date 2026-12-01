// ┌──────────────────────────────────────────────────────────────────────────────────────────────┐
// │ STAND-IN for the LLM. FOR LOGIC TESTS ONLY.                                                 │
// │ Everything returned here is a hand-written fixture. It is NOT genuine AI output and must     │
// │ never be reported as an AI integration result. Genuine Gemini testing: `npm run agents:try`. │
// └──────────────────────────────────────────────────────────────────────────────────────────────┘
// queue items: an object (returned as the model's JSON), an Error (thrown, like a provider failure) or a function(prompt).
export function standInAi(queue, { attemptsPerCall = 1 } = {}) {
  const calls = [];
  return {
    calls,
    generateJson: async (prompt) => {
      calls.push(prompt);
      if (queue.length === 0) throw new Error('stand-in queue is empty: the code made more LLM calls than the test expected');
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return { data: typeof next === 'function' ? next(prompt) : next, model: 'stand-in-model', provider: 'stand-in', attempts: attemptsPerCall };
    },
  };
}
