import test from 'node:test';
import assert from 'node:assert/strict';
import {compactDateLabel,taskDateLabel} from '../../src/features/tasks/v3/date-label.ts';
test('compact date rules preserve civil date, relative labels and explicit year',()=>{
 for(const [day,today,expected] of [['2026-12-11','2026-12-11','今天'],['2026-12-10','2026-12-11','昨天'],['2026-12-12','2026-12-11','明天'],['2026-12-13','2026-12-11','12-13'],['2027-01-01','2026-12-31','2027-01-01'],['2026-12-31','2027-01-01','2026-12-31'],['2024-02-29','2024-03-01','昨天']])assert.equal(compactDateLabel(day,today),expected);
 for(const zone of ['Asia/Tokyo','America/Los_Angeles','UTC']){
  assert.equal(taskDateLabel({kind:'date',date:'2027-01-01'},'2026-12-31',zone).label,'2027-01-01');
  assert.equal(taskDateLabel({kind:'floating',dateTime:'2026-12-11T00:30'},'2026-12-11',zone).label,'今天 00:30');
 }
});
test('instant and named zone project without altering exact source or DST identity',()=>{
 const value={kind:'instant',timestamp:'2026-12-31T16:30:00.000Z'};
 assert.equal(taskDateLabel(value,'2026-12-31','Asia/Tokyo').label,'2027-01-01 01:30');
 assert.equal(taskDateLabel(value,'2026-12-31','America/Los_Angeles').label,'今天 08:30');
 const zoned={kind:'zoned',dateTime:'2026-11-01T01:30',timeZone:'America/Los_Angeles',timestamp:'2026-11-01T08:30:00.000Z'};
 const later={...zoned,timestamp:'2026-11-01T09:30:00.000Z'};
 assert.equal(taskDateLabel(zoned,'2026-11-01','Asia/Tokyo').label,'今天 17:30');
 assert.equal(taskDateLabel(later,'2026-11-01','Asia/Tokyo').label,'今天 18:30');
 assert.match(taskDateLabel(zoned,'2026-11-01','UTC').exact,/America\/Los_Angeles.*08:30/);
 assert.equal(taskDateLabel(null,'2026-11-01','UTC'),null);
});
