// The compact drawer retains its original sections. On desktop reveal the
// parent before asking Playwright for a child (hidden content stays inert).
export async function revealMore(side){
 if(await side.evaluate(el=>!!el.closest('.compact-mobile')))return;
 const more=side.getByRole('button',{name:'更多',exact:true});
 if(await more.getAttribute('aria-expanded')==='false')await more.click();
 await side.locator('#sidebar-section-more[data-open=true]:not([data-motion-busy])').waitFor();
}

export async function openSidebarGroup(side,name){
 if(['标签','历史记录','规划视图','业务模块','工作台工具','更多筛选'].includes(name))await revealMore(side);
 const section=side.getByRole('button',{name,exact:true});
 if(await section.getAttribute('aria-expanded')==='false')await section.click();
}
