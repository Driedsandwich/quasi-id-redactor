// The pinned cased BERT normalizer cleans whitespace/control characters and
// adds spacing around CJK characters. It preserves the spelling of each piece.
export function alignedTokens(tokenizer, text) {
  let normalized = '';
  const starts = [];
  const ends = [];
  let sourceOffset = 0;
  for (const character of text) {
    const clean = tokenizer.normalizer.normalize(character);
    normalized += clean;
    for (let i = 0; i < clean.length; i++) {
      starts.push(sourceOffset);
      ends.push(sourceOffset + character.length);
    }
    sourceOffset += character.length;
  }

  const tokens = [];
  for (const word of normalized.matchAll(tokenizer.pre_tokenizer.pattern)) {
    let offset = word.index;
    const limit = word.index + word[0].length;
    const pieces = tokenizer.tokenize(word[0], { add_special_tokens: false });
    for (const piece of pieces) {
      const consumed = piece === '[UNK]' ? limit - offset : piece.replace(/^##/, '').length;
      tokens.push({
        id: tokenizer.token_to_id(piece),
        start: starts[offset],
        end: ends[offset + consumed - 1],
        wordStart: starts[word.index],
        wordEnd: ends[limit - 1],
      });
      offset += consumed;
    }
    if (offset !== limit) throw new Error('The BERT tokenizer could not align this input.');
  }
  return tokens;
}
