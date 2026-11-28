/**
 * src/scholarshipLoader.js
 * Loads and unifies Government scholarships (data/scholarships.json) and
 * Bank / Private CSR scholarships (data/private_scholarships.json).
 */

const govtRaw = require('../data/scholarships.json');
const privateRaw = require('../data/private_scholarships.json');

const governmentScholarships = govtRaw.map((scheme) => ({
  ...scheme,
  sourceType: scheme.sourceType || 'government',
  provider: scheme.provider || scheme.level || 'Government of India'
}));

const privateScholarships = privateRaw.map((scheme) => ({
  ...scheme,
  sourceType: scheme.sourceType || 'private',
  provider: scheme.provider || scheme.level || 'Private CSR'
}));

const allScholarships = [...governmentScholarships, ...privateScholarships];

module.exports = {
  governmentScholarships,
  privateScholarships,
  allScholarships
};
