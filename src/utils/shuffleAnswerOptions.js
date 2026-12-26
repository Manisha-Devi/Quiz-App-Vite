// Shuffle only position-independent MCQs; keep original answer identity.
export function shuffleAnswerOptions(questions, random = Math.random) {
  return questions.map(question => {
    const { options, answer } = question;
    if (!Array.isArray(options) || options.length < 2 ||
        !Number.isInteger(answer) || answer < 0 || answer >= options.length ||
        options.some(option => typeof option !== 'string')) return question;
    const plain = value => String(value ?? '').replace(/<[^>]*>/g, ' ').trim();
    const dependent = /\b(?:all|none|both|any|either|neither)\s+(?:of\s+)?(?:the\s+)?(?:above|below|preceding|following|previous|options?\s+[a-f]|[a-f]\s+(?:and|or)\s+[a-f])\b|\b(?:option|choice)\s+[a-f]\b|\b[a-f]\s+(?:and|or|&)\s+[a-f]\b|\b(?:first|last|second|third)\s+(?:option|choice)\b/i;
    if (/match\s+(?:the\s+)?columns?|\bcolumn\s*[-–]?\s*[xy]\b/i.test(plain(question.question)) ||
        options.some(option => /^[A-F][).:]\s/i.test(plain(option)) || dependent.test(plain(option))) ||
        dependent.test(plain(question.question)) || dependent.test(plain(question.explanation)) ||
        (options.length === 2 && options.every(option => /^(true|false|yes|no)$/i.test(plain(option))))) return question;
    const order = options.map((_, index) => index);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order.every((index, position) => index === position)) order.push(order.shift());
    return { ...question, originalOptionIndices: order.map(index => question.originalOptionIndices?.[index] ?? index), options: order.map(index => options[index]), answer: order.indexOf(answer) };
  });
}
