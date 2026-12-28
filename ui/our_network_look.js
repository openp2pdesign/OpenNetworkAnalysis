// The colours and the sizes of the view "Our network": all of them are here,
// and only here. The drawing (ui/network/) has none of its own, because
// another view can have other colours. (The colours of the buttons are in
// tokens.json and ui/network/network.css.)
export const ourNetworkLook = {
    background: '#FAF4EE',
    grid: '#F0DFD0',
    lines: {
        discussions: { normal: '#9DBBD1', chosen: '#3B6F94', other: '#E6E8E8' },
        changes: { normal: '#6F93B0', chosen: '#234E70', other: '#DDE2E4' },
        // In pixels: a line of one, and how much it grows
        thinnest: 0.9,
        growth: 1.05,
        dash: 6,
        space: 5,
        // How much a line bends. The two networks bend on the two sides
        bend: 0.12
    },
    people: {
        // With All edges, everybody
        same: '#94A3B8',
        withoutEdges: '#E9EBF1',
        outline: '#3F4A73',
        // While somebody is chosen, the others
        other: '#EEF0F4',
        otherOutline: '#B9BDCB',
        outlineWidth: 1,
        chosenOutlineWidth: 3
    },
    // From the lowest value to the highest
    gradient: ['#FFFFCC', '#A1DAB4', '#41B6C4', '#2C7FB8', '#253494'],
    communities: ['#A9CBE8', '#F3CF80', '#ADD6A3', '#DDB6DD', '#E3BFA6', '#C3C9D6', '#9FD8D2', '#E9A9A4'],
    ring: '#C9BDB2',
    names: { colour: '#0F172A', other: '#64748B', size: 12, weight: 500 },
    // The radius of a circle, for the value 0 and for the highest one. The
    // places leave room for the largest
    sizes: { smallest: 7, largest: 26, same: 11, withoutEdges: 5.5 }
};
