const { test } = require('node:test');
const assert = require('node:assert/strict');
const { decodePolyline, geographicWindows, regionalQueries } = require('../lib/route-windows');
// Google's published polyline decoding example: 3 points, no live requests.
const sample = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
test('decodes a known polyline, rejects malformed and truncated strings',()=>{
  assert.deepEqual(decodePolyline(sample),[{latitude:38.5,longitude:-120.2},{latitude:40.7,longitude:-120.95},{latitude:43.252,longitude:-126.453}]);
  for(const invalid of ['', 'broken-route',sample.slice(0,-1),'!']) assert.equal(decodePolyline(invalid),null);
});
test('four geography windows cover the path while retaining a strict bounded budget',()=>{
  const windows = geographicWindows(sample);
  assert.equal(windows.length,4);
  assert.ok(windows[0].rectangle.low.latitude<38.5);
  assert.ok(windows.at(-1).rectangle.high.latitude>43.252);
  for(const w of windows){ assert.ok(w.rectangle.high.longitude>w.rectangle.low.longitude);assert.ok(w.rectangle.high.latitude>w.rectangle.low.latitude); }
  assert.equal(regionalQueries(sample,1500,24).length,4);
  assert.deepEqual(regionalQueries(sample,780,12),[]);
  assert.deepEqual(regionalQueries(sample,1500,3),[]);
  assert.deepEqual(regionalQueries('bad',1500,24),[]);
});
