const assert = require('node:assert/strict');
const { test } = require('node:test');
const handler = require('../api/nearby-stops');

async function request(body) {
  const res = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; },
    end() { return this; }
  };
  await handler({ method: 'POST', headers: { 'content-type': 'application/json' }, body }, res);
  return res;
}

test('invalid coordinates and blank manual input fail before contacting Google', async () => {
  assert.equal((await request({ latitude: 91, longitude: 0, address: ' ' })).code, 400);
});

test('manual location is geocoded, then an empty local search expands the radius', async t => {
  const oldKey = process.env.GOOGLE_MAPS_API_KEY;
  process.env.GOOGLE_MAPS_API_KEY = 'test';
  t.after(() => {
    if (oldKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
    else process.env.GOOGLE_MAPS_API_KEY = oldKey;
  });
  const radii = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    if (url instanceof URL) {
      assert.equal(url.searchParams.get('address'), 'Jersey City, NJ');
      return { ok: true, json: async () => ({status: 'OK', results: [{
        formatted_address: 'Jersey City, NJ', geometry: { location: {lat: 40.71, lng: -74.06} }
      }]}) };
    }
    const search = JSON.parse(options.body);
    assert.equal(search.rankPreference, 'DISTANCE');
    assert.deepEqual(search.locationRestriction.circle.center, { latitude: 40.71, longitude: -74.06 });
    radii.push(search.locationRestriction.circle.radius);
    return {ok: true, json: async () => ({places: radii.length === 1 ? [] : [
      {id: 'closed', displayName: { text: 'Closed Park' }, currentOpeningHours: {openNow: false}},
      {id: 'restricted', displayName: { text: 'Restricted Park' }, dogsAllowed: false},
      {id: 'park', displayName: { text: 'Riverside Park' }, parkingOptions: {freeParkingLot: true}}
    ]})};
  });
  const res = await request({ address: 'Jersey City, NJ' });
  assert.equal(res.code, 200);
  assert.deepEqual(radii, [5000, 30000]);
  assert.deepEqual(res.data.stops, [{
    id: 'park', name: 'Riverside Park', address: '', dogsAllowed: false, hasParking: true
  }]);
});
