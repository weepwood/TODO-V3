export type WorkspaceUI='mobile'|'desktop';

// Select a Web presentation once when entering a workspace. Window size,
// pointer type and orientation never decide which component tree is mounted.
export function workspaceUI(search:string,agent:string,mobileHint?:boolean,native=false):WorkspaceUI{
 if(native)return 'desktop';
 const choice=new URLSearchParams(search).get('ui');
 if(choice==='mobile'||choice==='desktop')return choice;
 return mobileHint||/iPhone|iPod|Android.+Mobile|Windows Phone/i.test(agent)?'mobile':'desktop';
}

export function browserWorkspaceUI(native=false){
 const agent=navigator as Navigator&{userAgentData?:{mobile:boolean}};
 return workspaceUI(location.search,agent.userAgent,agent.userAgentData?.mobile,native);
}
