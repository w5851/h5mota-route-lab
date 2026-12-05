// Decode a proposed chapter permutation into *reachable* next decisions.
// Only this chapter's selected doors and pickups are eligible; the actual
// coin opening and fixed eastern ending keep their own inventory constraints.
#define QIYUE_MIDSET_LIBRARY
#include "midset.cpp"
struct Gene{Order o;int fee=235,fly=445,reserve=0,red=0;};
struct Phen{int val=-INF,real=-INF;Gene g;Order seq;};
Mid src;Order ending,model;string output;int optimum=-INF,attempt=0,hits=0,closest=300;unordered_map<u64,pair<int,int>>chapterCache;
void goalSet(const string&path,int cut,int variant){
 auto raw=readSteps(path);bool seen[NT]={};for(int i:src.ids)seen[i]=true;int key[3]={},refkey[3]={};int neg=0;
 for(int j=0;j<(int)raw.size();j++){int id=raw[j];if(id<450&&seen[id])continue;
  if(variant&1&&id==197||variant&2&&id==19||variant&4&&id==51||variant&4&&id==52||
     variant&8&&id==167||variant&16&&id==144||variant&32&&id==47||variant&64&&id==65||
     variant&128&&(id==198||id==213))continue;
  if(j<cut){if(id>=546)continue;
   if(id>=450){int k=gtype[id]-35;id=450+k*32;while(seen[id])id++;refkey[k]++;}
   model.push_back(id);seen[id]=true;
   if(id<450){int t=gtype[id];if(t>=4&&t<=6)key[t-4]++;if(t==18)key[1]--;}
  }else{if(id<450)seen[id]=true;ending.push_back(id);}
 }
 auto extra=[&](int id,int j){if(seen[id])return;int t=gtype[id];if(t>=4&&t<=6)key[t-4]++;model.insert(model.begin()+min(j,(int)model.size()),id);seen[id]=true;ending.erase(remove(ending.begin(),ending.end(),id),ending.end());};
 if(variant&256)extra(148,10);if(variant&512)extra(63,14);
 if(variant&1024)extra(167,16);if(variant&2048)extra(144,12);if(variant&4096)extra(53,20);
 // Match keys to this chapter and to any doors before the next merchant.
 int need[3]={};for(int id:ending){if(id>=450)break;int t=gtype[id];if(t>=4&&t<=6)need[t-4]++;if(t==18)need[1]--;}
 for(int k=0;k<3;k++){int count=max(0,key[k]-src.s.k[k]+max(0,need[k]));
  if(refkey[k]>count)for(int j=model.size()-1;j>=0&&refkey[k]>count;j--)if(model[j]>=450&&gtype[model[j]]==35+k){model.erase(model.begin()+j);refkey[k]--;}
  while(refkey[k]<count){int id=450+32*k;while(seen[id])id++;model.insert(model.begin()+min((int)model.size(),6+2*refkey[k]),id);seen[id]=true;refkey[k]++;}
 }
}
Phen project(Gene g,bool count=true){
 Phen x;x.g=move(g);State s=src.s;Order avail=x.g.o;int l=0;bool healed[4]={};
 while(!avail.empty()&&l++<140){State travel=s;if(x.g.reserve>0&&((int)x.seq.size()<x.g.reserve))travel.fly=0;
  auto&nav=navFor(travel,x.g.fee,x.g.fly);Path take;int at=-1,sel=-1;
  for(int j=0;j<(int)avail.size();j++){int id=avail[j];int t=gtype[id],p=gc[id];
   if(id<450){if(s.m[p]!=t||stage[id]&&!s.done[p]||t<7&&!s.k[t-4])continue;
    if(t>=8&&t<=12&&s.gold<goalPrice(t,id)||t>=22&&fight(t,s)>=INF||id==128&&s.atk<x.g.red||id==96&&s.def<19)continue;
    if(s.coin&&!s.done[126]&&find(avail.begin(),avail.end(),126)!=avail.end()&&(id==150||t==9&&s.def+1>=s.atk))continue;
   }else if(s.gold<sale[t-35])continue;
   int hint=-1;for(int jj=j+1;jj<(int)avail.size()&&jj<j+6;jj++)if(avail[jj]<450){hint=gc[avail[jj]];break;}
   Path pth;if(id>=450){auto a=pathTo(s,nav,6,hint),b=pathTo(s,nav,216,hint);pth=a.score<b.score?a:b;}
   else pth=pathTo(s,nav,p,hint);
   if(pth.stand<0||s.hp<=nav.loss[pth.stand])continue;
   if(t>=22){State w=s;w.hp-=nav.loss[pth.stand];if(w.hp<=fight(t,w))continue;}
   take=pth;at=j;sel=id;break;
  }
  if(at<0){if(s.hp<650&&s.gold>=5&&s.treas-src.s.treas<3){auto a=pathTo(s,nav,216),b=pathTo(s,nav,6);take=a.score<b.score?a:b;
    if(take.stand>=0&&nav.loss[take.stand]<s.hp)sel=546+s.treas++;}
   if(sel<0)break;
  }else avail.erase(avail.begin()+at);
  apply(s,sel,nav,take,nullptr);if(s.hp<=0)break;x.seq.push_back(sel);
 }
 x.val=-160000-180*(int)avail.size()+min(2000,s.hp)/25+min(s.gold,50);
 if(!avail.empty()||s.hp<=0){if(!avail.empty()&&(int)avail.size()<closest&&avail.size()<=5){closest=avail.size();cerr<<"blocked at "<<s.pos<<" HP "<<s.hp<<" "<<s.atk<<"/"<<s.def<<" gold "<<s.gold<<" key "<<s.k[0]<<","<<s.k[1]<<","<<s.k[2]<<" tools "<<s.shoe<<","<<s.fly<<" missing";for(int id:avail)cerr<<" "<<id;cerr<<"\n";}return x;}
 Order all=src.ids;all.insert(all.end(),x.seq.begin(),x.seq.end());all.insert(all.end(),ending.begin(),ending.end());
 Order plan=shopPlan(all),used;int left=0,debt=0;if(!expand(plan,used,left,debt))return x;
 u64 hash=6342;for(int id:used)hash=mixer(hash^(2000+id));auto it=chapterCache.find(hash);
 if(it!=chapterCache.end()){x.val=it->second.first;x.real=it->second.second;return x;}
 auto r=solve(used);if(r.complete){
  x.real=r.score;x.val=r.score+28*min(left,4);hits++;
  if(r.score>optimum){auto rt=solve(used,output);if(rt.score!=r.score)throw runtime_error("chapter shadow mismatch");
   optimum=r.score;cerr<<attempt<<" HP "<<optimum<<" at chapter end "<<s.hp<<" money "<<s.gold<<" shoes "<<s.shoe<<" fly "<<s.fly<<"\n";}
 }else{x.val=-90000+int(30000.*r.at/used.size());}
 if(chapterCache.size()>250000)chapterCache.clear();chapterCache[hash]={x.val,x.real};return x;
}
void changeGene(Gene&g){auto&o=g.o;int n=o.size(),a=ri(n),b=ri(n),v=ri(100);if(a>b)swap(a,b);
 if(v<21){if(ri(4))b=min(n-1,a+1+ri(13));if(ri(2))rotate(o.begin()+a,o.begin()+b,o.begin()+b+1);else rotate(o.begin()+a,o.begin()+a+1,o.begin()+b+1);}
 else if(v<38){if(ri(2))b=min(n-1,a+ri(14));swap(o[a],o[b]);}
 else if(v<52){int len=min(n-a,2+ri(8));Order z(o.begin()+a,o.begin()+a+len);o.erase(o.begin()+a,o.begin()+a+len);int p=ri(o.size()+1);o.insert(o.begin()+p,z.begin(),z.end());}
 else if(v<74){int focus=o[ri(n)],p=coord(focus),rr=2+ri(4);if(p<0)return;Order aa,bb;int start=ri(2)?a:0,stop=ri(2)?b:n-1;
  for(int i=0;i<n;i++){int q=coord(o[i]);(i>=start&&i<=stop&&q>=0&&manh(p,q)<=rr?aa:bb).push_back(o[i]);}
  int j=ri(bb.size()+1);if(ri(4)==0)reverse(aa.begin(),aa.end());bb.insert(bb.begin()+j,aa.begin(),aa.end());o=move(bb);}
 else if(v<83){vector<int>sets[]={ {65,50,49,48,3,4,229,17,19,47,64,51,36,21,20,52},{199,198,213,197,196,421,210,211,165,150,151},{147,162,101,159},{221,126,93,94,319,78},{128,143,114,110,141,142},{165,151,150,210,211,196,421},{93,94,319,65,50,49,19,4,229},{96,86,71,89,104,87},{186,154,124,218,220} };
  auto &z=sets[ri(9)];Order part;for(int i:z){auto f=find(o.begin(),o.end(),i);if(f!=o.end()){part.push_back(i);o.erase(f);}}
  if(ri(4)==0)reverse(part.begin(),part.end());int j=ri(o.size()+1);o.insert(o.begin()+j,part.begin(),part.end());}
 else if(v<88)reverse(o.begin()+a,o.begin()+min(n,b+1));else if(v<93)g.reserve=ri(n+6);
 else if(v<98){g.fee=ri(3)?80+ri(370):500+ri(4200);g.fly=ri(2)?200+ri(950):1800+ri(6500);}else g.red=ri(3)?20:0;
}
int main(int ac,char**av){if(ac<9)return 2;init();loadbase();src=startAt(av[1],stoi(av[2]));int seed=stoi(av[5]);rng.seed(seed);output=av[7];goalSet(av[3],stoi(av[4]),stoi(av[8]));int lim=stoi(av[6]);Gene baseg{model};auto best=project(baseg),cur=best;vector<Phen>bank{best};
 for(attempt=1;attempt<=lim;attempt++){if(attempt%1561==0){cur=ri(3)?best:bank[ri(bank.size())];if(ri(2)){auto g=cur.g;for(int k=0;k<2+ri(6);k++)changeGene(g);auto r=project(move(g));if(r.val>cur.val-8500)cur=move(r);}}
  auto g=cur.g;changeGene(g);if(ri(11)==0)changeGene(g);
  auto w=project(move(g));int d=w.val-cur.val;double temp=(95+75*(attempt/1561%4))*pow(.018,(attempt%1561)/1561.);
  if(d>=0||ri(100000)<100000*exp(d/temp)){cur=move(w);
   if(ri(24)==0&&cur.seq.size()>=model.size()){auto g=cur.g;g.o.clear();for(int id:cur.seq)if(id<546)g.o.push_back(id);
    if(g.o.size()==model.size()){auto nw=project(move(g));if(nw.val>=cur.val)cur=move(nw);}}
   if(cur.val>best.val)best=cur;if(ri(250)==0){if(bank.size()<22)bank.push_back(cur);else{int k=ri(bank.size());if(bank[k].val<cur.val||ri(6)==0)bank[k]=cur;}}}
  if(attempt%40000==0)cerr<<"steps "<<attempt<<" chaptersize "<<model.size()<<" complete "<<hits<<" full HP "<<optimum<<" value "<<best.val<<"\n";
 }return 0;}
