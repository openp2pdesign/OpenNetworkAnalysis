// Which names are written, and where. A name never covers another name or a
// circle: when there is no room, the first ones of the list win. No page here:
// also used by the tests.
//
//   chooseNames(people, { width, height, line, covers })
//     people  [{ id, x, y, radius, text, wide (the width of the text), always }]
//             in the order of who comes first; all of them, also those whose
//             name is not wanted (text: ''), because of their circles
//     line    the height of a line of text
//     covers  [{ left, top, right, bottom }]: what is over the drawing (panels,
//             buttons), where a name can't be read
//     -> [{ id, text, x, y }]  x: the middle of the text, y: the middle of the line
//
// always: written also when there is no free place (the person chosen).

const meets = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// Finds what is near a box without looking at everything
const boxes = function(size) {
    const squares = new Map();
    const each = function(box, visit) {
        for (let c = Math.floor(box.left / size); c <= Math.floor(box.right / size); c++) {
            for (let r = Math.floor(box.top / size); r <= Math.floor(box.bottom / size); r++) {
                if (visit(c + ' ' + r)) return true;
            }
        }
        return false;
    };
    return {
        add: box => each(box, function(key) {
            if (!squares.has(key)) squares.set(key, []);
            squares.get(key).push(box);
            return false;
        }),
        isFree: box => !each(box, key => (squares.get(key) || []).some(other => (other.circleOf === undefined || other.circleOf !== box.nameOf) && meets(other, box)))
    };
};

export function chooseNames(people, { width, height, line, covers = [] }) {
    const inside = people.filter(p => p.x > -p.radius && p.x < width + p.radius && p.y > -p.radius && p.y < height + p.radius);
    const taken = boxes(80);
    covers.forEach(taken.add);
    inside.forEach(p => taken.add({ circleOf: p.id, left: p.x - p.radius, right: p.x + p.radius, top: p.y - p.radius, bottom: p.y + p.radius }));
    const names = [];
    inside.forEach(function(p) {
        if (!p.text) return;
        const half = p.wide / 2;
        const below = p.radius + line / 2 + 1;
        const beside = p.radius + half + 4;
        const slant = p.radius * 0.75;
        const places = [[0, below], [0, -below], [beside, 0], [-beside, 0], [slant + half, slant + line / 2], [-slant - half, slant + line / 2], [slant + half, -slant - line / 2], [-slant - half, -slant - line / 2]];
        const boxAt = ([dx, dy]) => ({ nameOf: p.id, left: p.x + dx - half, right: p.x + dx + half, top: p.y + dy - line / 2, bottom: p.y + dy + line / 2 });
        const isInside = box => box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height;
        const place = places.find(function(each) {
            const box = boxAt(each);
            return isInside(box) && taken.isFree(box);
        }) || (p.always ? places.find(each => isInside(boxAt(each))) || places[0] : null);
        if (!place) return;
        taken.add(boxAt(place));
        names.push({ id: p.id, text: p.text, x: p.x + place[0], y: p.y + place[1] });
    });
    return names;
}
