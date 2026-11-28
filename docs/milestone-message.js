function milestoneDescription(record){
 const n=record.target,category=record.category?record.category.toLowerCase():'';
 if(!Number.isInteger(n)||n<1)return 'This milestone celebrates a documented achievement and positive contributions to Canela.';
 const quantity=(singular,plural=singular+'s')=>n===1?'one '+singular:n+' '+plural;
 switch(record.metric){
  case 'shifts':return n===1?'This milestone celebrates attending a first Canela shift — taking the opportunity to engage with the community and connect with Leadership.':'This milestone recognizes participation in at least '+quantity('voluntary Canela shift')+', celebrating continued engagement and commitment to our community.';
  case 'commendations':return 'This milestone recognizes receiving at least '+quantity(category?category+' commendation':'commendation')+' for documented positive contributions to the Canela community.';
  case 'awards':return 'This milestone celebrates receiving at least '+quantity('Canela recognition award')+', reflecting a record of recognized excellence and meaningful contributions.';
  case 'Joint event':return 'This partnership milestone celebrates participating in at least '+quantity('joint event')+' with Canela, strengthening the connection between our communities.';
  case 'Shift visit':return 'This partnership milestone recognizes at least '+quantity('recorded shift visit')+' by alliance representatives, celebrating active engagement between our communities.';
  case 'Commendation':return 'This partnership milestone recognizes at least '+quantity('alliance commendation')+' for exceptional support and positive contributions to our partnership.';
  case 'anniversary':return 'This milestone celebrates the first anniversary of our alliance — one year of partnership and shared opportunities for collaboration.';
  default:return 'This milestone celebrates a documented achievement and positive contributions to Canela.';
 }
}
function milestoneMessageText(record,recipient){
 const organization=record.subjectType==='alliance';
 return '# 🍦 | Milestone Recognition\n\nCongratulations to **'+recipient+'** on achieving **'+record.name+'**!\n\n'+milestoneDescription(record)+'\n\n'+(organization?'Thank you for being part of our journey and for helping strengthen the connection between our communities. We look forward to continued collaboration!':'Thank you for your dedication and for being a valued part of Canela. We look forward to celebrating your continued growth and contributions!')+'\n\n*Every scoop makes a difference.*\n\n-# This is not an automated message, these milestones are as of **Nov. 27, 2026**. Milestones are awarded when they can be looked through and a message can be sent. :heart:';
}
export {milestoneDescription,milestoneMessageText};
