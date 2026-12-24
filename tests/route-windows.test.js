const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decodePolyline, routeAnchors } = require('../lib/route-windows');
// Google's published polyline decoding example: 3 points, no live requests.
const sample = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
test('decodes a known polyline, rejects malformed and truncated strings',()=>{
  assert.deepEqual(decodePolyline(sample),[{latitude:38.5,longitude:-120.2},{latitude:40.7,longitude:-120.95},{latitude:43.252,longitude:-126.453}]);
  for(const invalid of ['', 'broken-route',sample.slice(0,-1),'!']) assert.equal(decodePolyline(invalid),null);
});
test('short, malformed and sparse paths never trigger anchored discovery',()=>{
  assert.deepEqual(routeAnchors(sample,1500,24),[]);
  assert.deepEqual(routeAnchors(sample,780,12),[]);
  assert.deepEqual(routeAnchors('bad',1500,24),[]);
});
