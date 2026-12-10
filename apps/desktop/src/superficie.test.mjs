import assert from 'node:assert/strict';
import test from 'node:test';
import { enderecoDoPainel, precisaChave } from './superficie.mjs';

test('a signed-in person with no key on this computer needs one', () => {
  assert.equal(precisaChave({ token: null, usuario: null, equipe: null }, { usuario: 'Gregori', equipe: 'Master' }), true);
});

test('the same person and team keep the key they already have', () => {
  assert.equal(precisaChave({ token: 'k'.repeat(24), usuario: 'Gregori', equipe: 'Master' }, { usuario: 'Gregori', equipe: 'Master' }), false);
});

test('a different team asks for a new key', () => {
  assert.equal(precisaChave({ token: 'k'.repeat(24), usuario: 'Gregori', equipe: 'Master' }, { usuario: 'Gregori', equipe: 'Outra' }), true);
});

test('a page that is not signed in does not ask for a key', () => {
  assert.equal(precisaChave({ token: null }, {}), false);
});

test('the copy panel opens on the Copy page of the panel this computer uses', () => {
  assert.equal(enderecoDoPainel({ painel: 'https://painel.mastercopy.online' }), 'https://painel.mastercopy.online/anuncios');
  assert.equal(enderecoDoPainel({ painel: 'painel.mastercopy.online/' }), 'https://painel.mastercopy.online/anuncios');
});
