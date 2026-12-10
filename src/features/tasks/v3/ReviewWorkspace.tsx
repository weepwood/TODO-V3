import {TaskReview} from '../../workspaces/TaskReview.jsx';
import type {ComponentProps} from 'react';
// Lazy entry only: reuse the original report rendering tree.
export function ReviewWorkspace(props:ComponentProps<typeof TaskReview>){
 return <TaskReview {...props}/>;
}
