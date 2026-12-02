import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {makeDictionary} from '../../public/language-assets/dictionary.mjs';
import {individualQuoteCopy} from './individual-quote-copy.mjs';
import {applyIndividualQuoteEnglishDictionary} from './individual-quote-reading.mjs';

const publicFile = new URL('../../public/language-assets/data/fr-en/locations-particuliers.json', import.meta.url);

test('English reading uses the actual individual form label and both quote links', () => {
  const shipped = readFileSync(publicFile, 'utf8');
  assert.equal(applyIndividualQuoteEnglishDictionary(shipped), shipped);
  const translate = makeDictionary(JSON.parse(shipped));
  const {fr, en} = individualQuoteCopy;
  for (const field of ['instructions', 'contactText', 'contactLabel']) {
    assert.equal(translate(fr[field]), en[field]);
  }
  for (const field of ['primary', 'secondary']) {
    assert.equal(translate(fr[field] + ' →'), en[field] + ' →');
  }
  assert.match(translate(fr.instructions), /An individual/);
});

test('refresh removes the outdated restriction and retains unrelated local translations', () => {
  const obsolete = 'Le formulaire de devis en ligne est actuellement réservé aux professionnels. {p0} accepte les projets de particuliers ; contactez-nous par e-mail pour préciser le périmètre et les conditions applicables.';
  const fixture = JSON.stringify({[obsolete]: 'The online quote form is currently reserved for professionals.', 'Prix du site': 'Website price'});
  const updated = JSON.parse(applyIndividualQuoteEnglishDictionary(fixture));
  assert.ok(!Object.hasOwn(updated, obsolete));
  assert.equal(updated['Prix du site'], 'Website price');
});
