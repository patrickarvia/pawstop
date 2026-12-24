const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decodePolyline, encodePolyline, routeSections } = require('../lib/route-windows');
// Google's published polyline decoding example: 3 points, no live requests.
const sample = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
test('decodes a known polyline, rejects malformed and truncated strings',()=>{
  assert.deepEqual(decodePolyline(sample),[{latitude:38.5,longitude:-120.2},{latitude:40.7,longitude:-120.95},{latitude:43.252,longitude:-126.453}]);
  for(const invalid of ['', 'broken-route',sample.slice(0,-1),'!']) assert.equal(decodePolyline(invalid),null);
});
test('polyline round-trip and invalid/small route sections',()=>{
  assert.equal(encodePolyline(decodePolyline(sample)),sample);
  assert.deepEqual(routeSections({}, {durationMinutes:1500},24),[]);
  assert.deepEqual(routeSections({}, {durationMinutes:780},12),[]);
});
