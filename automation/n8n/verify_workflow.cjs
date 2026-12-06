// Run with Node.js. The tests invoke the JavaScript embedded in the shipped workflow.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const read = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'));
const flow = read('SpendLens_eGRID_Meter_Review.json');
const nodes = new Map(flow.nodes.map(node => [node.name, node]));
const next = name => flow.connections[name]?.main[0][0].node;
function runNode(name, input) {
  const execute = new Function('$input', nodes.get(name).parameters.jsCode);
  return execute({ first: () => input[0], all: () => input });
}
function report(items) {
  let name = next('Receive meter batch');
  while (name !== 'Export JSON report') {
    assert.equal(nodes.get(name).type, 'n8n-nodes-base.code');
    items = runNode(name, items);
    name = next(name);
  }
  return items[0].json;
}
const batch = read('Example_Meter_Batch.json');
assert.equal(flow.active, false);
assert.equal(next(next('Run sample batch')), next('Receive meter batch'));
assert.equal(next('Export JSON report'), 'Return report and attachment');
assert.deepEqual(runNode(next('Run sample batch'), [{json:{}}])[0].json, batch);
const verify = records => report([{ json: { batch_id: 'TEST', records } }]);
const demo = report([{ json: batch }]);
assert.deepEqual(demo, read('Example_Review_Report.json'));
assert.deepEqual(demo, report([{ json: batch }]));
assert.equal(demo.status, 'review_required');
assert.deepEqual(demo.coverage, {received:7, accepted:3, quarantined:4, national_benchmark_readings:1});
assert.deepEqual(demo.accepted_totals, {readings:3, electricity_mwh:200, tonnes_co2e:54.472});
assert.deepEqual(demo.by_facility.map(x => [x.facility_id,x.tonnes_co2e]), [['EAST',0],['HQ',34.967],['WEST',19.504]]);
assert.deepEqual(demo.exceptions.map(x => x.reasons), [['UNKNOWN_GRID'],['INVALID_ELECTRICITY'],['DUPLICATE_METER_MONTH'],['DUPLICATE_METER_MONTH']]);
assert.deepEqual(demo.by_month, [{period:'2023-09',...demo.accepted_totals}]);
const factors = runNode(next('Receive meter batch'), [{json:batch}])[0].json.factors;
const canonical = [...factors].sort((a,b)=>a.code < b.code ? -1 : 1).map(f=>f.code+','+f.lbPerMwh.toFixed(1)+'\n').join('');
assert.equal(createHash('sha256').update(canonical).digest('hex'),'e43537186909383dac5b0a0619b633e95af5255f38dbbefe3c307b9673f8357b');
const base = batch.records[0];
const all = verify(factors.map(f=>({...base,facility_id:f.code,egrid_code:f.code,unit:'MWh',electricity:100})));
assert.equal(all.status, 'complete');
assert.equal(all.coverage.accepted,28);
for (const [index,row] of all.readings.entries()) {
  assert.equal(row.tonnes_co2e, Number((factors[index].lbPerMwh*0.045359237).toFixed(6)));
}
assert.equal(verify([]).status,'empty_batch');
assert.equal(verify([null,{}]).status,'no_valid_readings');
for (const value of ['', ' ', null, false, -1, 'NaN', Infinity, '100kWh', [], {}, Number.MAX_VALUE]) {
  assert.deepEqual(verify([{...base,electricity:value}]).exceptions[0].reasons,['INVALID_ELECTRICITY']);
}
for (const patch of [{period:'2023-13'},{unit:'Wh'},{facility_id:''},{meter_id:'a/b'},{egrid_code:'constructor'}]) {
  assert.equal(verify([{...base,...patch}]).coverage.quarantined,1);
}
const dupe=verify([base,{...base,facility_id:' west ',meter_id:'main',electricity:null}]);
assert.equal(dupe.coverage.quarantined,2);
assert.deepEqual(dupe.accepted_totals,{readings:0,electricity_mwh:0,tonnes_co2e:0});
assert(dupe.exceptions.every(x=>x.reasons.includes('DUPLICATE_METER_MONTH')));
const months=verify([base,{...base,period:'2023-10'}]);
assert.equal(months.by_month.length,2);
const fractional=verify([{...base,electricity:'0.25',unit:'kWh'}]);
assert.equal(fractional.readings[0].electricity_mwh,0.00025);
const small=verify([1,2].map(i=>({...base,meter_id:'T'+i,electricity:2,unit:'kWh'})));
assert.equal(small.accepted_totals.tonnes_co2e,0.001);
const scale=Array.from({length:5000},(_,i)=>({...base,meter_id:'M'+i,electricity:1000,unit:'kWh'}));
assert.equal(verify(scale).accepted_totals.electricity_mwh,5000);
assert.throws(()=>verify([...scale,base]),/5,000/);
assert.throws(()=>report([]),/one n8n item/);
assert.throws(()=>report([{json:batch},{json:batch}]),/one n8n item/);
assert.throws(()=>report([{json:{batch_id:'bad/id',records:[]}}]),/batch_id/);
assert.throws(()=>report([{json:{batch_id:'OK',records:{}}}]),/records must be an array/);
if (process.argv.includes('--demo')) process.stdout.write(JSON.stringify(demo,null,2)+'\n');
else console.log('PASS: packaged graph, sample, all 28 rates, unit conversions, deduplication, validation, status, rounding, 5,000-row limit and repeatability.');
