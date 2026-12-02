'use strict';

// Checks article metadata, relative links and the Service Experience v2 policy.

const fs = require('node:fs');
const path = require('node:path');

const ARTICLES_DIR = path.join(__dirname, '..', 'articles');
const AUDIENCES = ['customers', 'dealers'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CANCELLATION_ARTICLES = ['cancel-or-change-an-appointment.md', 'faq.md'];
const FEE_ARTICLES = [...CANCELLATION_ARTICLES, 'fees-and-charges.md'];
const HISTORY_ARTICLES = [...CANCELLATION_ARTICLES, 'appointment-statuses.md'];

function checkPolicy(name, text) {
  const errors = [];
  const prose = text.replace(/\*/g, '');
  const requirePolicy = (pattern, message) => {
    if (!pattern.test(prose)) errors.push(`policy: ${message}`);
  };

  if (/\bConfirmed\b|\b(?:24|48)[ -]hours?\b|\$(?:25|40)\b/.test(prose)) {
    errors.push('policy: obsolete status, cancellation cutoff or fee');
  }
  if (CANCELLATION_ARTICLES.includes(name)) {
    requirePolicy(/cancel online only when your appointment is Booked/, 'online cancellation must be Booked only');
    requirePolicy(/up to and including exactly 2 hours before the start time/, 'include the exact two-hour boundary');
    requirePolicy(/After the (?:online cancellation )?deadline, call your dealer/, 'after the cutoff, call the dealer');
    requirePolicy(/checked in or used key drop, contact your service advisor/, 'checked-in and key-drop customers need their advisor');
    requirePolicy(/Online rescheduling isn't available yet/, 'do not promise online rescheduling');
  }
  if (FEE_ARTICLES.includes(name)) {
    requirePolicy(/There are no late-cancellation or no-show fees/, 'no late-cancellation or no-show fees');
    requirePolicy(/Diagnostic and repair fees are unchanged/, 'preserve diagnostic and repair fees');
  }
  if (HISTORY_ARTICLES.includes(name)) {
    requirePolicy(/Completed, canceled and no-show appointments appear under Past and canceled/, 'retain all three history statuses');
    requirePolicy(/90 days after the appointment's start time/, 'history retention starts at appointment start');
  }
  if (name === 'appointment-statuses.md') {
    const labels = [...prose.matchAll(/^\| ([A-Z][^|]*) \| .+ \|$/gm)]
      .map((match) => match[1]).filter((label) => label !== 'Status');
    const expected = ['Booked', 'Checked in', 'In service', 'Ready for pickup', 'Completed', 'Canceled', 'No-show'];
    if (JSON.stringify(labels) !== JSON.stringify(expected)) {
      errors.push('policy: use all seven current glossary labels in order');
    }
    requirePolicy(/\| Completed \| You have picked up your vehicle\. \|/, 'Completed means the customer picked up the vehicle');
    requirePolicy(/Appointments with any other status appear under Upcoming/, 'other statuses remain Upcoming');
  }
  return errors;
}

function parseFrontMatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = line.match(/^([A-Za-z_]+):\s*(.*)$/);
    if (pair) fields[pair[1]] = pair[2].trim();
  }
  return fields;
}

function checkArticle(name) {
  const text = fs.readFileSync(path.join(ARTICLES_DIR, name), 'utf8');
  const fields = parseFrontMatter(text);
  if (!fields) return ['missing front matter'];

  const errors = [];
  if (!fields.title) errors.push('missing title');
  if (!AUDIENCES.includes(fields.audience)) {
    errors.push(`audience must be one of: ${AUDIENCES.join(', ')}`);
  }
  const reviewed = fields.last_reviewed || '';
  if (!DATE_PATTERN.test(reviewed) || Number.isNaN(Date.parse(reviewed))) {
    errors.push('last_reviewed must be a date in YYYY-MM-DD format');
  }

  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const linked = path.resolve(ARTICLES_DIR, target.split('#')[0]);
    if (!fs.existsSync(linked)) errors.push(`broken link: ${target}`);
  }
  return [...errors, ...checkPolicy(name, text)];
}

const names = fs.readdirSync(ARTICLES_DIR).filter((name) => name.endsWith('.md')).sort();
let failed = 0;

for (const name of names) {
  const errors = checkArticle(name);
  if (errors.length === 0) {
    console.log(`✓ articles/${name}`);
    continue;
  }
  failed += 1;
  for (const error of errors) console.log(`✗ articles/${name}: ${error}`);
}

console.log(`\n${names.length - failed} of ${names.length} articles passed.`);
if (failed > 0) process.exitCode = 1;
