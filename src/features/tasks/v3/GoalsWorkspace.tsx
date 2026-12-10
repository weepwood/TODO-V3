import {GoalWorkspace} from '../../workspaces/GoalWorkspace.jsx';
import {ProjectGoals} from './ProjectGoals.tsx';
import type {ComponentProps} from 'react';
type Props=Omit<ComponentProps<typeof GoalWorkspace>,'renderProjectGoals'>&Pick<ComponentProps<typeof ProjectGoals>,'app'|'version'|'zone'|'lists'|'select'>;
export function GoalsWorkspace({app,version,zone,lists,select,...props}:Props){
 return <GoalWorkspace {...props} renderProjectGoals={(cutoff,onDirty)=><ProjectGoals key={'project:'+cutoff} app={app} version={version} cutoff={cutoff} zone={zone} lists={lists} onDirty={onDirty} select={select}/>}/>;
}
