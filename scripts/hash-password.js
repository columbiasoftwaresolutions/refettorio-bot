#!/usr/bin/env node
/**
 * Create a staff account entry for the STAFF_USERS environment variable.
 *
 *   npm run hash-password            (prompts for username and password)
 *
 * Prints a line like  maria:scrypt.<salt>.<hash>  — add it to STAFF_USERS
 * (comma-separated for several staff). Only the hash is stored; the password
 * itself is never written anywhere.
 */
const readlineSync = require('readline-sync');
const { hashPassword } = require('../auth');

const MIN_PASSWORD_LENGTH = 10;

const username = readlineSync.question('Staff username: ').trim().toLowerCase();
if (!/^[a-z0-9._-]{2,64}$/.test(username)) {
  console.error('Username must be 2-64 characters: letters, numbers, dot, dash or underscore.');
  process.exit(1);
}

const password = readlineSync.question('Password: ', { hideEchoBack: true });
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}
const confirm = readlineSync.question('Confirm password: ', { hideEchoBack: true });
if (password !== confirm) {
  console.error('Passwords did not match.');
  process.exit(1);
}

console.log('\nAdd this entry to STAFF_USERS (separate multiple staff with commas):\n');
console.log(`${username}:${hashPassword(password)}\n`);
