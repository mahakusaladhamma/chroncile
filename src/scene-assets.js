// Original SVG plan symbols. Dimensions are centimetres, artwork uses a 100 x 100 box.
const SceneAssets = (() => {
  const box = (x,y,w,h,r=3) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'"/>';
  const dot = (x,y,r) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
  const line = d => '<path fill="none" d="'+d+'"/>';
  const panel = box(2,2,96,96);
  const stripes = Array.from({length:7},(_,i)=>'M5 '+(14+i*12)+'h90').join('');
  const items = {
    sofa:['Sofa',220,95,box(1,2,98,96,9)+box(9,24,27,68)+box(36,24,28,68)+box(64,24,27,68)+box(1,21,9,74)+box(90,21,9,74)],
    chair:['Armchair',85,85,box(2,2,96,96,16)+box(14,24,72,68,12)+box(1,22,14,70)+box(85,22,14,70)],
    table:['Table',160,90,panel+box(7,9,86,82)],
    round:['Round table',120,120,dot(50,50,48)+dot(50,50,43)],
    stool:['Stool',48,48,dot(50,50,47)+dot(50,50,32)],
    bed:['Double bed',180,210,panel+box(6,5,41,20,5)+box(53,5,41,20,5)+box(4,29,92,68)+line('M4 40H96M70 97L96 78')],
    closet:['Wardrobe',160,60,panel+line('M50 0V100M2 5L49 95M51 95L98 5')],
    desk:['Workstation',165,85,panel+box(23,14,54,10)+box(29,53,43,21)+box(80,56,8,17)+line('M50 24V38M35 38H65')],
    tv:['Television',140,36,panel+box(6,20,88,22)+line('M50 42V82M32 82H68')],
    bar:['Bar counter',340,75,panel+line('M4 24H96M4 35H96M23 35V96M77 35V96')],
    sink:['Sink',66,55,panel+box(11,21,78,67,16)+dot(50,58,4)+line('M50 4V36')],
    bath:['Bathtub',90,185,box(1,1,98,98,14)+box(9,6,82,88,19)+dot(50,18,4)],
    toilet:['Toilet',52,76,box(4,1,92,23)+box(17,24,66,74,30)+box(25,33,50,55,22)],
    crate:['Crate',100,100,panel+line('M5 5L95 95M95 5L5 95')],
    rack:['Shelving',190,60,panel+line('M25 2V98M50 2V98M75 2V98')],
    machine:['Generator',180,120,panel+box(4,9,46,82)+dot(74,49,20)+line('M10 19H44M10 30H44M10 41H44M10 52H44M10 63H44M10 74H44')],
    stairs:['Stairs',150,300,panel+line(stripes+'M50 85V16L38 30M50 16L62 30')],
    lift:['Lift',190,190,panel+box(9,9,82,82)+line('M30 65V30L20 42M30 30L40 42M70 30V65L60 53M70 65L80 53')],
    pillar:['Column',64,64,dot(50,50,47)+dot(50,50,32)],
    car:['Car',190,440,box(4,1,92,98,15)+box(14,26,72,52,10)+line('M14 26L21 37H79L86 26M14 78L23 68H77L86 78M21 37L23 68M79 37L77 68M16 6H32M68 6H84')],
    bin:['Dumpster',170,110,panel+box(5,5,90,90)+line('M50 5V95M10 45H40M60 45H90')],
    tree:['Tree',230,230,dot(30,40,28)+dot(65,35,30)+dot(69,66,27)+dot(36,69,28)+dot(50,50,12)],
    bush:['Shrub',120,95,dot(30,50,28)+dot(55,32,28)+dot(70,60,28)+dot(40,70,23)],
    coffin:['Coffin',85,208,'<polygon points="26,2 74,2 98,25 74,98 26,98 2,25"/>'+line('M50 15V70M25 32H75')],
    altar:['Altar',175,85,panel+dot(15,20,6)+dot(85,20,6)+box(34,30,32,42)+line('M50 30V72')],
    bag:['Blood bag',35,52,box(10,12,80,74,10)+box(23,25,54,35)+line('M36 42H64M50 30V54M50 86V98')]
  };
  // Compact placement lists in metres relative to the upper left corner.
  const templates = {
    Bedroom:[5,4,'bed 1.6 1.2;closet 4.5 1.2 90;chair 4.3 3.2;table 1 3.4'],
    'Motel room':[7,5,'bed 1.5 1.3;desk 4 0.6;chair 4 1.6;tv 1.5 4.7;closet 6 3.9;wall 5 1.3 90 2.6;wall 6 2.6 0 2;door 5 1.8 90;toilet 6.5 0.6;sink 5.6 0.5;bath 6.4 1.8 90'],
    Apartment:[10,7,'wall 6 3.5 90 7;door 6 4 90;bed 8 1.4;wall 8 4.5 0 4;door 8 4.5;bath 9.4 5.8;toilet 6.6 5;sink 7.6 6.6;sofa 1.1 3.5 270;table 2.6 3.5 90;tv 5.6 2 90;bar 2 0.6;round 3 5.6;stool 2 5.6;stool 4 5.6'],
    Nightclub:[14,10,'bar 3 1.7;bar 6.4 1.7;stool 2 2.6;stool 3 2.6;stool 4 2.6;stool 6 2.6;stool 7 2.6;sofa 12 1;round 12 2.4;sofa 12 9 180;round 12 7.6;pillar 5 5;pillar 10 5;desk 1.2 8;light 8 6'],
    Office:[6,5,'desk 3 1.8 180;chair 3 0.7;chair 2.4 3 180;chair 3.6 3 180;rack 5.6 1.4 90;tree 1 1'],
    Warehouse:[16,11,'rack 2 1;rack 5 1;machine 14 2;crate 2 5;crate 3.2 5;crate 2 6.2;crate 12 8;crate 13.2 8;pillar 6 5;pillar 10 5;stairs 1.1 9'],
    'Hospital room':[7,5,'bed 1.5 1.3;bed 5.5 1.3;sink 3.5 0.4;chair 1 4;chair 6 4;rack 5.6 4.6'],
    Basement:[8,6,'stairs 1 1.8;coffin 4 2;altar 4 4.2;crate 7 1;machine 6.7 4.8;light 4 3'],
    Garage:[12,9,'car 2 3;car 5 3;pillar 6.5 5;car 8 3;lift 11 1;stairs 11 4'],
    Alley:[6,14,'bin 1 2;car 4.5 5;crate 1 3.3;bush 1 12;light 3 9'],
    Villa:[16,12,'wall 6 6 90 12;wall 10 6 90 12;door 6 7 90;door 10 7 90;stairs 8 2;sofa 3 2;round 3 4;chair 1.5 5 180;chair 4.5 5 180;bed 13 2;closet 15 4 90;table 13 8;altar 3 10;light 8 8']
  };
  function make(kind,x,y,w,h,id,extra={}) {
    return {id:id(),kind,x,y,w,h,angle:0,name:'',...extra};
  }
  function place(asset,x,y,id,angle=0) {
    const [,w,h] = items[asset];
    return make('furniture',x,y,w*.4,h*.4,id,{asset,angle});
  }
  function build(name,cx,cy,id) {
    const [w,h,list] = templates[name], left=cx-w*20, top=cy-h*20;
    const out=[make('room',cx,cy,w*40,h*40,id),
      make('door',cx,cy+h*20,44,8,id),make('window',cx,top,64,8,id)];
    for(const part of list.split(';')) {
      const [asset,u,v,a,len]=part.split(' '), x=left+u*40, y=top+v*40, angle=Number(a||0);
      out.push(items[asset] ? place(asset,x,y,id,angle) :
        asset==='light' ? make('light',x,y,240,240,id) : make(asset,x,y,(len||1)*40,8,id,{angle}));
    }
    return out;
  }
  return {items,templates,make,place,build};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SceneAssets;
