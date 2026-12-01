const pairs={
 forward:['前进','Move'],forming:['旋转','Orbit'],defending:['旋转','Orbit'],leaving:['散开','Drift'],
 scene:['场景','Scene'],baseline:['原版对照','Original'],pause:['暂停','Pause'],resume:['继续','Resume'],step:['单步','Step'],reset:['同组重置','Replay'],newSeed:['随机换组','New sample'],speed:['速度','Speed'],slow:['0.35× 慢放','0.35× Slow'],
 ecosystem:['完整生态','Ecosystem'],merge:['3 + 2 合群观察','3 + 2 merging'],four:['4 只 · 普通前进','4 fish · forward'],five:['5 只 · 随机旋转','5 fish · random rotation'],medium:['中鱼 · 范围与避让','Medium · range & evasion'],orbit:['无大鱼 · 自发旋转','No predator · spontaneous'],water:['水波互动 · 解围与防御','Ripples · rescue & defense'],layers:['动态分层 · 吸收与散开','Dynamic lanes · join & disperse'],fusion:['旋转群靠近融合','Nearby rotating schools fuse'],
 hint:['/ 纯净 · − 群体 · = 行为与判定','/ clean · − schools · = behavior & geometry'],
 hint_ecosystem:['右侧新生、左侧消失；点击水面影响附近鱼群。','Schools enter from the right and leave on the left. Click the water to interact.'],
 hint_merge:['合群不强制旋转；连续在前方点击可诱发防御。','Merging does not force rotation. Repeated ripples ahead can trigger defense.'],
 hint_four:['四只会受水波影响，但不能触发旋转防御。','Four fish react to ripples but cannot form a rotating defense.'],
 hint_five:['随机旋转或连续水波触发；旋转即防御。','Spontaneous or ripple-triggered rotation is always defensive.'],
 hint_medium:['保留范围与前进规则；中鱼可加入小鱼旋转区。','Original ranges and forward motion remain. Medium schools can join rotating small fish.'],
 hint_orbit:['无大鱼也会随机旋转；连续前方水波也可触发。','No predator is needed. Repeated ripples ahead can also trigger rotation.'],
 hint_water:['点击鱼群后方助推，连续点击前方阻滞并诱发防御。','Click behind to boost; click repeatedly ahead to hinder and trigger defense.'],
 hint_layers:['一群一层，随加入增加层数与半径；各层保持不同半径和疏密。','One school starts with one lane. Admissions add lanes with varied radii and density.'],
 hint_fusion:['融合后每群6秒；周围仍有大鱼时继续防御。','Fusion lasts 6 seconds per school; nearby predators extend the defense.'],
 solos:['零散小鱼','Solo fish'],loner:['独行','Loner'],home:['寻家','Seek'],playful:['玩耍','Play'],hint_solos:['独行、随遇而安与陪转；散鱼不计入鱼群数。','Loners, easygoing joiners and playful companions never count as schools.'],
 small:['小鱼','Small'],mid:['中鱼','Medium'],protected:['防御','Protected'],caught:['捕食','Caught'],departed:['离场','Departed'],seed:['种子','Seed'],merged:['合群','Merged'],blocked:['阻挡','Block'],
 merging:['合流','Merge'],activeDefense:['防御','Guard'],notYet:['旋转','Orbit'],core:['核心','Core'],join:['汇入','Join'],outer:['外围','Outer'],admitted:['加入','Join'],closed:['满额','Full'],remaining:['剩余','Remaining'],wave:['水波','Ripple'],orbitArea:['活动','Area'],lane:['层','Lane'],cohorts:['鱼群','Schools'],fused:['融合','Fused'],
 clean:['纯净','Clean'],schools:['群体','Schools'],details:['详细','Details'],switchMode:['点击切换可视化模式','Switch visualization mode'],stepTitle:['暂停并前进一步','Pause and advance one step'],
};
const states={
 '前进':['前进','Move'],'巡游':['巡游','Cruise'],'范围回归':['回归','Return'],
 '旋转防御':['旋转','Orbit'],'自由旋转':['旋转','Orbit'],'汇入旋转':['旋转','Orbit'],
 '等待散开':['旋转','Orbit'],'逐层散开':['散开','Drift'],'突窜':['加速','Dash'],
 '追逐':['捕食','Hunt'],'捕食后恢复':['巡游','Cruise'],'绕开防御':['避让','Evade'],
 '避让':['避让','Evade'],'水波助推':['加速','Boost'],'水波阻滞':['减速','Slow'],
 '避开内圈':['避让','Evade'],'等待外圈':['巡游','Cruise'],'独行':['独行','Solo'],
 '随遇而安':['寻家','Seek'],'贪玩探索':['玩耍','Play'],'陪伴旋转':['旋转','Orbit'],'寻找旋转':['玩耍','Play'],
};
export function tr(key,en=false){return pairs[key]?.[en?1:0]??key;}
export function stateText(state,en=false){return states[state]?.[en?1:0]??state;}
export function groupText(state,en=false){return tr(state==='school'?'forward':state,en);}
export function layerText(i,total,en=false){return total===1?tr('orbitArea',en):`${tr('lane',en)} ${i+1}/${total}`;}

export function fishLabel(f,en=false){
  if(f.soloKind==='loner')return en?'Solo':'独行';
  if(f.soloKind==='playful')return en?'Play':'玩耍';
  if(f.soloKind==='home'&&!['旋转防御','自由旋转','汇入旋转','等待散开','逐层散开'].includes(f.state))return en?'Seek':'寻家';
  if(f.type==='shark'&&['追逐','突窜'].includes(f.state))return en?'Hunt':'捕食';
  if(f.type==='shark'&&f.state==='前进')return en?'Cruise':'巡游';
  return stateText(f.state,en);
}
