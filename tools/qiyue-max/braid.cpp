// Reconnect whole regions with a sparse frontier over their *independent*
// histories. Unlike a sliding window, the west, shopping and eastern tours can
// move past one another even when their starting indices differ by 50 actions.
#define QIYUE_BAND_LIBRARY
#include "band.cpp"
using grps=vector<vector<int>>;
struct History {int link;Choice c;};
struct Entry {State s;u64 served=0;int link=-1;Choice c{};double baseline=0,rank=0;};
struct Act {int id,qty,typ,p;double val;};
struct Prefix {State s;Log l;};
Prefix loadPrefixB(const string &file,int cut){
 ifstream f(file);string line;getline(f,line);getline(f,line);istringstream keys(line);Prefix b;static Nav zero{};int end=0,low=500;
 while(cut-->0&&getline(f,line)){istringstream in(line);int id;array<int,12>w;if(!(in>>id))break;for(int &j:w)in>>j;
  apply(b.s,id,zero,{b.s.pos,0,3,0,id<450?gc[id]:216,0},nullptr);if(id>=546)b.s.treas++;
  auto&s=b.s;s.pos=w[1];s.hp=w[2];s.atk=w[3];s.def=w[4];s.gold=w[5];for(int k=0;k<3;k++)s.k[k]=w[6+k];s.shoe=w[9];s.fly=w[10];s.ev=w[11];s.minhp=s.beforeMin=low=min(low,s.hp);
  b.l.actions.push_back(id);b.l.snapshots.push_back(w);end=w[0];}
 string k;while((int)b.l.keys.size()<end&&keys>>k)b.l.keys.push_back(k);return b;
}
int regionB(int p){if(p<0)return 6;int x=p%15,y=p/15;
 if(y<=4&&x<7||x<=2&&y<10)return 0;
 if(x<=5&&y>=10||x<6&&y>=8)return 1;
 if(x>=10&&y<=4||x>=13&&y<=6)return 2;
 if(x>=11&&y>=7||x>=10&&y>=10)return 3;
 if(y>=10)return 4;return 5;}
int worth(const State&s){return (s.water?s.hp/2:s.hp)+40*s.gold;}
struct ModelB {vector<Act> a;grps groups;vector<u64>stride;vector<int> gid;};
ModelB layout(const string&ref,const Prefix&pre,int seed,int variant,int red20){
 ModelB z;bool used[NT]={};vector<int> ids;ifstream f(ref);string line;getline(f,line);getline(f,line);
 double old=700;bool water=false;int ph=0;vector<int> groupOf;int preK[3]={pre.s.k[0],pre.s.k[1],pre.s.k[2]};
 int id,idx,pos,hp,at,de,gold,yk,bk,rk,sh,fl,ev;bool samePrefix=true;
 while(getline(f,line)){istringstream s(line);if(!(s>>id>>idx>>pos>>hp>>at>>de>>gold>>yk>>bk>>rk>>sh>>fl>>ev))continue;
  water|=id==SP;double w=(water?hp*.5:hp)+40*gold;double delta=w-old;old=w;
  if(id<450&&pre.s.done[id]||id>=450&&id<546)continue;
  if(id>=546){if(id<546+pre.s.treas)continue;
   if(!z.a.empty()&&z.a.back().id>=1000){z.a.back().qty++;z.a.back().val+=delta;continue;}id=1000+z.a.size();}
  int t=id>=1000?38:gtype[id];if(id<450){if(used[id])continue;used[id]=true;}
  int p=id<450?gc[id]:-1;z.a.push_back({id,id>=1000?1:0,t,p,delta});
 }
 // With a different prefix, the reference may omit activities already done in
 // the other opening. By construction all mandatory stat purchases are kept.
 for(int id:base)if(id<450&&!used[id]&&!pre.s.done[id]&&gtype[id]>=8&&gtype[id]<=11){
  int t=gtype[id];z.a.insert(z.a.end()-1,{id,0,t,gc[id],-40.*(t<=9?(stage[id]?6:3):20)});used[id]=true;}
 auto eraseID=[&](int i){z.a.erase(remove_if(z.a.begin(),z.a.end(),[=](auto&v){return v.id==i;}),z.a.end());};
 auto insertID=[&](int i,int before,double value){if(used[i]||pre.s.done[i])return;auto it=find_if(z.a.begin(),z.a.end(),[=](auto&v){return v.id==before;});z.a.insert(it==z.a.end()?z.a.end()-1:it,{i,0,gtype[i],gc[i],value});used[i]=true;};
 if(variant&1){eraseID(44);insertID(40,25,0);}if(variant&2)eraseID(19);if(variant&4)eraseID(65);
 if(variant&8)insertID(42,43,110);if(variant&16){eraseID(51);insertID(63,49,0);}
 if(variant&32){eraseID(69);eraseID(54);}
 if(variant&64){eraseID(47);}if(variant&128)eraseID(87);
 int n=z.a.size(),kc[3]={-preK[0],-preK[1],-preK[2]};z.groups.resize(12);
 // key purchases form a separate chain for each colour. A healer can be used
 // on any stop at a merchant; repeated healing does not advance the volcano.
 int orderMode=seed%6;
 for(int i=0;i<n;i++){auto&v=z.a[i];int p=v.p,t=v.typ,id=v.id,reg=regionB(p);
  if(t>=4&&t<=6)kc[t-4]++;if(t==18)kc[1]--;
  if(id==SP||id==BOSS||id==9||v.id>=1000&&v.qty>6)reg=10;
  else if(v.id>=1000)reg=9;
  else if(id==54||id==69)reg=orderMode==0?10:5;
  else if(id==128||id==126||id==96||id==98||id==COIN)reg=orderMode<=1?5:11;
  if(reg==5&&p>=0&&p/15<=5&&(orderMode==3||orderMode==4))reg=0;
  if(reg==4&&p>=0&&p%15<7&&orderMode!=2)reg=1;
  if((id==4||id==229||id==19||id==49||id==50||id==65)&&orderMode>=3)reg=4;
  z.groups[reg].push_back(i);
 }
 if(red20){auto &grp=z.groups[11];stable_sort(grp.begin(),grp.end(),[&](int a,int b){
   auto pr=[&](int j){int id=z.a[j].id;return id==98?0:id==COIN?1:id==126?2:id==128?3:4;};return pr(a)<pr(b);});}
 for(int t=0;t<3;t++){int id=450+t*32;for(int i=0;i<kc[t];i++){while(pre.s.done[id])id++;z.groups[6+t].push_back(z.a.size());z.a.push_back({id++,0,35+t,-1,-40.*sale[t]});}}
 z.groups.erase(remove_if(z.groups.begin(),z.groups.end(),[](auto&g){return g.empty();}),z.groups.end());
 u64 s=1;for(auto&g:z.groups){z.stride.push_back(s);if(s>UINT64_MAX/(g.size()+1))throw runtime_error("state encoding overflow");s*=g.size()+1;}
 return z;
}
int braid(const Prefix&pre,const ModelB&z,int width,int fee,int noise,int red20,int thresh,const string&out){
 vector<Entry> beam(1),dest;beam[0].s=pre.s;vector<History> links;int n=z.a.size();double total=0;for(auto&v:z.a)total+=v.val;
 int best=-INF;
 for(int depth=0;depth<n;depth++){dest.clear();unordered_map<u64,int> dup;
  for(auto &q:beam){auto &s=q.s;auto&nav=navFor(s,fee,2*fee);
   for(int k=0;k<(int)z.groups.size();k++){auto &chain=z.groups[k];int used=q.served/z.stride[k]%(chain.size()+1);if(used==(int)chain.size())continue;
    int a=chain[used];auto&v=z.a[a];int id=v.id,t=v.typ;if(!available(s,id))continue;
    if(id==BOSS&&depth!=n-1||id==128&&s.atk<red20||id==SP&&s.atk+s.def<54)continue;
    if(t>=4&&t<=6&&s.k[t-4]==0||t>=35&&t<=37&&s.k[t-35]>=(t==35?5:4))continue;
    auto offer=[&](Path p,int qty){if(p.stand>=0&&s.hp<=nav.loss[p.stand])return;
     Entry x;x.s=s;act(x.s,id,qty,&nav,p);if(x.s.hp<=0&&id!=BOSS)return;
     x.link=q.link;x.c={(short)a,(short)qty,(short)fee,(short)(fee*2),p};x.served=q.served+z.stride[k];x.baseline=q.baseline+v.val;
     auto&w=x.s;double low=w.done[126]?max(0,155-w.hp)*.32:max(0,2150-w.hp)*.16;
     x.rank=worth(w)-x.baseline+(42+w.ev*.69)*w.shoe+(104+w.ev*.9)*w.fly
      +72*w.k[0]+125*w.k[1]+180*w.k[2]-low;
     u64 vars=w.pos+256ull*(w.shoe+16*(w.fly+2*(w.gold+512ull*w.ev)));
     u64 hash=mixer(x.served)^mixer(vars);auto[it,newly]=dup.emplace(hash,dest.size());
     if(newly)dest.push_back(move(x));else if(w.hp>dest[it->second].s.hp)dest[it->second]=move(x);
    };
    if(id>=1000)offer(Path{},0);
    auto at=[&](int goal){for(int d=0;d<4;d++){int u=adj[goal][d^1];if(u<0||nav.cost[u]>=INF||!direct(u,goal,d))continue;
      bool item=t>=13&&t<=21;Path p{u,d,item?1:3,0,goal,0};
      if(id>=1000){int h=min(s.gold/5,51-s.treas);if(h>0){offer(p,h);if(v.qty<h)offer(p,v.qty);if(v.qty>2&&h>2)offer(p,2);}}
      else{offer(p,0);if(item){p.kind=2;p.extra=zone[nav.v][goal];offer(p,0);}
       if(t>=35&&s.hp<800&&s.gold>=sale[t-35]+5&&s.treas<46){offer(p,1);if(s.gold>=sale[t-35]+15)offer(p,3);}}}};
    if(t>=35){at(6);at(216);}else at(gc[id]);
   }
  }
  if(dest.empty())return -INF;
  if(depth==n-1){auto it=max_element(dest.begin(),dest.end(),[](auto&a,auto&b){return a.s.hp<b.s.hp;});best=it->s.hp;
   if(best>thresh){vector<Choice> path{it->c};for(int j=it->link;j>=0;j=links[j].link)path.push_back(links[j].c);reverse(path.begin(),path.end());
    auto s=pre.s;Log l=pre.l;for(auto&c:path){auto&nav=navFor(s,c.price,c.flyPrice);act(s,z.a[c.si].id,c.qty,&nav,c.path,&l);}
    if(!s.won||s.hp!=best||s.beforeMin<=0)throw runtime_error("inconsistent braid trace");
    ofstream f(out+".txt");f<<best<<" 1 "<<best<<' '<<min(s.beforeMin,best)<<" 27 27 "<<s.dmgWalk<<" "<<s.dmgBat<<" "<<s.gold<<'\n';
    for(auto&key:l.keys)f<<key<<' ';f<<'\n';ofstream o(out+".ord");for(int j=0;j<(int)l.actions.size();j++){f<<l.actions[j];o<<l.actions[j]<<' ';for(int v:l.snapshots[j])f<<' '<<v;f<<'\n';}o<<'\n';
   }return best;
  }
  vector<int> ord(dest.size());iota(ord.begin(),ord.end(),0);
  for(auto &d:dest)d.rank+=int(mixer(d.served^mixer(d.s.pos+depth))%(1+noise));
  int cap=min((int)dest.size(),width*5);
  partial_sort(ord.begin(),ord.begin()+cap,ord.end(),[&](int a,int b){return dest[a].rank>dest[b].rank;});
  beam.clear();unordered_map<u64,int> count;int per=max(3,width/50);
  auto take=[&](int i){auto &c=dest[i];links.push_back({c.link,c.c});c.link=(int)links.size()-1;beam.push_back(move(c));};
  for(int i=0;i<cap&&(int)beam.size()<width;i++){auto j=ord[i];if(count[dest[j].served]++>=per)continue;take(j);ord[i]=-1;}
  for(int i=0;i<cap&&(int)beam.size()<width;i++)if(ord[i]>=0)take(ord[i]);
 }
 return best;
}
int main(int ac,char**av){if(ac<8)return 2;init();loadbase();auto pre=loadPrefixB(av[1],stoi(av[3]));string ref=av[2],out=av[7];rng.seed(stoul(av[4]));int total=stoi(av[5]),width=stoi(av[6]),best=-INF;
 for(int it=0;it<total;it++){int variant=it<6?0:ri(256);int mode=it<6?it:ri(6);int red=ac>8?stoi(av[8]):ri(3)?20:0;
  auto z=layout(ref,pre,mode,variant,red);int fee=it<6?230:155+ri(160);int v=braid(pre,z,width,fee,ri(60),red,best,out);
  if(v>best){best=v;cerr<<"run "<<it<<" HP "<<best<<" mode "<<mode<<" variant "<<variant<<"\n";}else if(it%10==9)cerr<<"run "<<it+1<<" best "<<best<<"\n";
 }}
