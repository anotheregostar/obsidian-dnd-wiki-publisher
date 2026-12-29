import {test} from 'node:test';
import assert from 'node:assert/strict';
import {feedbackEnabled,feedbackNotice} from '../feedback.mjs';
import {logEnabled,auditNotice} from '../question-log.mjs';

test('repeat notices remain on by default, but can be hidden without disabling storage',()=>{
 const env={QUESTION_LOG:{},FEEDBACK_DB:{},QUESTION_LOG_ENABLED:'true',QUESTION_LOG_NOTICE_ACKNOWLEDGED:'true',COMPANION_FEEDBACK_ENABLED:'true',COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED:'true'};
 assert.match(auditNotice(env),/Private question diagnostics enabled/);
 assert.match(feedbackNotice(env),/Feedback: answer held privately/);
 env.COMPANION_REPEAT_PRIVACY_NOTICES='false';
 assert.equal(auditNotice(env),'');assert.equal(feedbackNotice(env),'');
 assert(logEnabled(env));assert(feedbackEnabled(env));
 env.QUESTION_LOG_NOTICE_ACKNOWLEDGED='false';env.COMPANION_FEEDBACK_NOTICE_ACKNOWLEDGED='false';
 assert(!logEnabled(env));assert(!feedbackEnabled(env));
});
