/** Stands in for the AI service. It answers in the same format and never leaves this computer. */
import { createServer } from "node:http";

function tone(user) {
  const texts = [...user.matchAll(/text_id: (\S+)\n<(text-\S+)>\n([^]*?)\n<\/\2>/g)];
  const [rule] = JSON.parse(user.slice(user.indexOf("["), user.indexOf("\n\nTexts:")));
  const findings = texts.flatMap(([, text_id, , text]) => {
    const quote = /[^.!?]*(?:Peinlich|embarrassing)[^.!?]*[.!?]/.exec(text)?.[0].trim();
    if (!quote) return [];
    const base = {
      text_id,
      rule_id: rule.id,
      confidence: "high",
      explanation: "This mocks people.",
    };
    return [
      { ...base, quote, rewrite: "Du bist willkommen." },
      { ...base, quote: "Words that are not in the text", rewrite: "" },
    ];
  });
  return { findings };
}

function draft(user) {
  const nothing = Object.fromEntries(
    "terms when any_of names max_words form char max rule breaks fine"
      .split(" ")
      .map((k) => [k, null]),
  );
  const rule = { severity: "error", lang: ["de", "en"], why: "The guide says so.", ...nothing };
  const rules = [
    {
      ...rule,
      id: "short",
      type: "sentence_length",
      max_words: 12,
      source_quote: "No sentence has more than twelve words.",
    },
    {
      ...rule,
      id: "no-cheap",
      type: "banned_terms",
      terms: [{ term: "cheap", use: "fair" }],
      source_quote: "We never say cheap.",
    },
    {
      ...rule,
      id: "made-up",
      type: "sentence_length",
      max_words: 5,
      source_quote: "This is not in the guide.",
    },
  ];
  return { rules: user.includes("twelve words") ? rules : [] };
}

createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const [system, user] = JSON.parse(body).messages.map((m) => m.content);
    if (user.includes("BROKEN")) return res.writeHead(401).end("{}");
    const content = JSON.stringify(system.includes("brand guideline") ? draft(user) : tone(user));
    const send = () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    };
    setTimeout(send, user.includes("SLOW") ? 8_000 : 50);
  });
}).listen(Number(process.env.PORT), "127.0.0.1");
