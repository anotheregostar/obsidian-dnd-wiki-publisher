import {feedbackEnabled,feedbackRetention} from './feedback.mjs';
import {logEnabled,retentionDays} from './question-log.mjs';
import {WIKI} from './release.mjs';

// Static, private help response. No index access, question record, AI or feedback snapshot.
export function helpData(env,configured,crossCampaign){
 const campaigns=[...new Set((Array.isArray(configured)?configured:[configured]).filter(c=>['Waterdeep','Candlekeep'].includes(c)))];
 if(!campaigns.length)return null;
 const lines=[
  '**Obelisk Companion — player guide**',
  'Ask about your campaign using the published wiki. Try a question in everyday language!',
  '',
  '**Commands**',
  '`/ask` Who has the stone? · What happened last session? · Show me a picture of an NPC.',
  '`/who` Look up a character or faction.',
  '`/quest` Check a quest objective and progress.',
  '`/recap` Latest session, or enter a date (YYYY-MM-DD).',
  '`/relationships` Look up how two characters are connected.',
  '`/search` Find notes using keywords.',
  '`/view` Enter a note or “last session”; optionally choose a renderer such as Key Events.',
  '`/ob-status` Check the connected wiki version.',
  '`/ob-help` Show this guide.',
  '',
  '**Tips**',
  'Campaigns here: '+campaigns.join(', ')+'. '+(crossCampaign?'Leave the campaign blank for cross-campaign searches. If a question has answers in both campaigns, choose one (or Both campaigns) before the answer is shown.':'Choose a campaign to narrow results. Without one, the first configured campaign is used.'),
  'If a name is ambiguous, select a suggested match or ask a follow-up. Open source links or the wiki page for full details. Use Previous/Next for longer answers and artwork.',
  'Replies are private to you unless you set `share: true`. The bot uses published player-facing records, not the original private transcripts.',
  '',
  '**Feedback & privacy**',
  feedbackEnabled(env)?'Helpful and Flag for review let you rate answers and optionally choose a reason. For feedback, an answer snapshot is held privately for 10 minutes; clicked ratings are kept for '+feedbackRetention(env)+' days.':'Feedback is currently off.',
  logEnabled(env)?'Question diagnostics are stored privately for '+retentionDays(env)+' days to improve answers. Avoid sharing personal information.':'Question diagnostics are currently off.',
  'The guide itself is not logged.'
 ];
 return {content:lines.join('\n'),flags:64,allowed_mentions:{parse:[]},components:[{type:1,components:[{type:2,style:5,label:'Open Obelisk wiki',url:WIKI}]}]};
}
