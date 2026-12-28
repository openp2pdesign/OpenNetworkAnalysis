// Sizes and colours, from the numbers and from the look that the view gives
// (ui/our_network_look.js). The drawing and the legend both take them from
// here, so they always agree. Sizes are the ones of a circle's radius, in the
// units of the drawing (place.js). No Meteor: also used by the tests.

const parts = colour => [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16));

// share: from 0 to 1. Between two colours of the gradient, their mix
export function gradientColour(gradient, share) {
    const place = Math.max(0, Math.min(1, share)) * (gradient.length - 1);
    const first = Math.min(gradient.length - 2, Math.floor(place));
    const from = parts(gradient[first]);
    const to = parts(gradient[first + 1]);
    return '#' + from.map((value, i) => Math.round(value + (to[i] - value) * (place - first)).toString(16).padStart(2, '0')).join('');
}

export const sizeOf = (look, share) => look.sizes.smallest + (look.sizes.largest - look.sizes.smallest) * Math.max(0, Math.min(1, share));
export const shareOf = (value, highest) => (highest > 0 ? value / highest : 0);

// What a line's width is, in pixels
export const widthOf = (look, weight) => look.lines.thinnest + look.lines.growth * Math.log(weight);

// Community 1, 2, 3...: after the last colour they start again. The number is
// always written too
export const communityColour = (look, community) => look.communities[(community - 1) % look.communities.length];

// How each person looks: Map of id -> { size, colour, community, value }
//   linked      the ids of the people with edges in the network shown
//   values      { id: number }, or null when nothing is measured
//   highest     the highest of the values
//   communities { id: number }, or null
export function peopleLook(look, ids, { linked, values, highest, communities }) {
    return new Map(ids.map(function(id) {
        if (!linked.has(id)) return [id, { size: look.sizes.withoutEdges, colour: look.people.withoutEdges, community: null, value: null }];
        const value = values && Number.isFinite(values[id]) ? values[id] : null;
        const community = (communities && communities[id]) || null;
        const share = shareOf(value, highest);
        let colour = look.people.same;
        if (communities) colour = community ? communityColour(look, community) : look.people.withoutEdges;
        else if (values) colour = gradientColour(look.gradient, share);
        return [id, { size: values ? sizeOf(look, share) : look.sizes.same, colour, community, value }];
    }));
}

// The three circles of the legend: the smallest there can be, the middle and
// the highest value
export function legendValues(whole, highest) {
    if (!(highest > 0)) return [0];
    const values = whole ? [0, Math.max(1, Math.round(highest / 2)), highest] : [0, highest / 2, highest];
    return values.filter((value, i) => values.indexOf(value) === i);
}
// The widths of the legend: one, the middle and the most
export const legendWeights = most => [1, Math.round((1 + most) / 2), most].filter((weight, i, all) => all.indexOf(weight) === i);
