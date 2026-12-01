    /* ---------- 鱼形路径数据 ---------- */
    const sharkPaths = [
        [[400,-504],[448,-520],[484,-552],[400,-504],[372,-552],[484,-552],[480,-584],[460,-552]],
        [[412,-492],[496,-496],[448,-520],[412,-492],[420,-484],[496,-496],[484,-552],[556,-524],[496,-496]],
        [[540.112,-530.057],[568,-560],[556,-524],[568,-484],[539.951,-516.511]],
        [[515.182,-504.951],[532,-500],[527.597,-510.745]],
        [[451.802,-488.751],[476,-468],[471.314,-491.832]],
        [[422.357,-540.787],[423.935,-536.004],[431.981,-539.929]],
        [[403.389,-505.13],[408.884,-500.689],[410.159,-507.386],[415.059,-503.697],[416.053,-509.351],[420.466,-506.287],[421.853,-511.284],[426.424,-509.017],[428.698,-513.566]],
        [[414.694,-494.095],[414.159,-499.887],[419.444,-497.79],[418.594,-502.723],[423.569,-500.998],[422.812,-505.156],[428.461,-504.803],[428.461,-504.803]]
    ];
    const sharkClose = [false,false,false,false,false,true,false,false];
    const sharkMouthPath = [[400,-504],[448,-520],[412,-492]];

    const mediumPaths = [
        [[392,-704],[388,-736],[376,-720],[392,-704],[420,-720],[432,-728],[428,-712],[420,-720],[388,-736]]
    ];
    const mediumClose = [false];

    const smallPaths = [
        [[396,-664],[396,-648],[388,-656],[396,-664],[412,-656],[420,-660],[420,-652],[412,-656],[396,-648]]
    ];
    const smallClose = [false];

    /* ---------- 中心化 & 缩放 ---------- */
    function centerAndScale(paths, scale, customCenter) {
        const all = paths.flat();
        const cx = customCenter ? customCenter.x : all.reduce((s,p) => s + p[0], 0) / all.length;
        const cy = customCenter ? customCenter.y : all.reduce((s,p) => s + p[1], 0) / all.length;
        return paths.map(path => path.map(p => [
            -(p[0] - cx) * scale,
            -(p[1] - cy) * scale
        ]));
    }

    const sharkAll = sharkPaths.flat();
    const sharkCX = sharkAll.reduce((s,p) => s + p[0], 0) / sharkAll.length;
    const sharkCY = sharkAll.reduce((s,p) => s + p[1], 0) / sharkAll.length;


export const shapes = {
 shark: { paths: centerAndScale(sharkPaths, 0.8, {x:sharkCX,y:sharkCY}), close:sharkClose, mouth:centerAndScale([sharkMouthPath],0.8,{x:sharkCX,y:sharkCY})[0] },
 medium:{paths:centerAndScale(mediumPaths,1), close:mediumClose},
 small:{paths:centerAndScale(smallPaths,1.2),close:smallClose}
};
