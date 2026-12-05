// Finish the western stat purchases as a separate subproblem before the eastern sweep.
#define QIYUE_ROLL_LIBRARY
#include "roll.cpp"
struct W{State s;int tr=-1;Move m{};int grade=0;double rank=0,account=0,bonus=0;u64 shape=0;};
void outWest(const string&out,const Log&l){ofstream f(out+".txt");auto&last=l.snapshots.back();int low=500;for(auto&p:l.snapshots)low=min(low,p[2]);f<<last[2]<<' '<<(l.actions.back()==BOSS)<<' '<<last[2]<<' '<<low<<' '<<last[3]<<' '<<last[4]<<" 0 0 "<<last[5]<<'\n';
 for(auto&k:l.keys)f<<k<<' ';f<<'\n';ofstream o(out+".ord");for(int i=0;i<(int)l.actions.size();i++){o<<l.actions[i]<<' ';f<<l.actions[i];for(int j:l.snapshots[i])f<<' '<<j;f<<'\n';}o<<'\n';}
int main(int ac,char**av){if(ac<7)return 2;init();loadbase();string src=av[1],full=av[2],out=av[6];int cut=stoi(av[3]),width=stoi(av[4]),seed=stoi(av[5]),mode=ac>7?stoi(av[7]):0;rng.seed(seed);shoeFee=ac>8?stoi(av[8]):235;flyFee=shoeFee*2;slack=0;
 auto pre=prefixAt(src,cut);auto policy=start(full);vector<W> beam(1),all;beam[0].s=pre.s;vector<Chain> links;double stageBest=-1e12;int best=-INF;
 State peak;peak.atk=peak.def=27;peak.hp=0;double fair[NT]={};
 for(int id:base){int t=gtype[id];if(t>=8&&t<=11)fair[id]=-40*(t<=9?(stage[id]?6:3):20);
  if(t>=13&&t<=16)fair[id]=pot[t];if(t==17)fair[id]=400;if(t>=22&&t<=33)fair[id]=max(0,80*mnReward[t]-(t==29?285:t==32?1984:fight(t,peak)));}
 auto write=[&](const W&w,bool tail,const Order&o,int expected){auto s=pre.s;auto l=pre.l;vector<Move> ms;for(int k=w.tr;k>=0;k=links[k].parent)ms.push_back(links[k].m);
  reverse(ms.begin(),ms.end());for(auto&m:ms){State sp=s;if(mode>=4)sp.fly=0;if(m.id==-1)throw runtime_error("bad input");auto&n=navFor(sp,shoeFee,flyFee);use(s,m.id,n,m.p,&l);}
  if(s.hp!=w.s.hp||s.gold!=w.s.gold)throw runtime_error("bad W prefix");if(tail){auto r=simulateFrom(o,s,&l);if(r.hp!=expected||l.actions.back()!=BOSS)throw runtime_error("bad W completion");}
  outWest(tail?out:out+"-west",l);};
 vector<Order> policies={policy};Order east={159,147,162,100,102,86,71,70,87,73,298,58,59,89,104,208,193,223,224,179,164,149,134,163,177,132,44,29,14,239,43,13,12,11,236,26,25,22,38};
 for(int style=0;style<3;style++){Order q;if(style==1)rotate(east.begin(),east.begin()+14,east.end());if(style==2)rotate(east.begin(),east.begin()+11,east.end());bool used[NT]={};
  for(int id:{96,128,89}){q.push_back(id);used[id]=true;}for(int id:east)if(!used[id]){q.push_back(id);used[id]=true;}for(int id:policy)if(!used[id]){q.push_back(id);used[id]=true;}policies.push_back(move(q));}
 Order goals;for(int id:base)if(id<450&&!pre.s.done[id]){int p=gc[id],t=gtype[id];if(t==21||t==34)continue;
  if(p%15<=8||p==84||p==114||p==143||p==145||p==146||p==147||p==159||p==162||p==101||p==221||p==86||p==132||p==220||p==175||p==189||p==190)goals.push_back(id);}
 for(int depth=0;depth<83&&!beam.empty();depth++){all.clear();unordered_map<u64,int> dupe;vector<int>stagePool;
  for(int i=0;i<(int)beam.size();i++){auto&w=beam[i];auto&s=w.s;if(s.done[126]&&s.done[150]&&s.atk>=20&&s.def>=20&&(mode<4||s.done[421]&&s.done[229]&&s.done[96]))stagePool.push_back(i);}
  sort(stagePool.begin(),stagePool.end(),[&](int a,int b){return beam[a].rank>beam[b].rank;});
  for(int j=0;j<min(110,(int)stagePool.size());j++){auto&w=beam[stagePool[j]];auto&s=w.s;double v=w.account+w.bonus*.98+s.shoe*75+s.fly*180+200*s.done[96];if(v>stageBest){stageBest=v;write(w,false,{},0);}
   for(auto&o:policies){auto r=simulateFrom(o,s);if(r.value>=900000&&r.hp>best){best=r.hp;write(w,true,o,best);if(best>-1500)cerr<<"depth "<<depth<<" hp "<<best<<"\n";}}}
  for(auto&q:beam){auto&s=q.s;State travel=s;if(mode>=4)travel.fly=0;auto&n=navFor(travel,shoeFee,flyFee);
   auto offer=[&](int id,Path a){if(!safe(s,id,n,a))return;int t=gtype[id];W v;v.s=s;use(v.s,id,n,a,nullptr);auto&w=v.s;v.m={id,a};v.tr=q.tr;
    v.shape=q.shape^(id<450?mixer(id+423):0);v.account=q.account+w.hp-s.hp+40*(w.gold-s.gold)-(id<450?fair[id]:0);
    double g=0;if(id<450){if(gc[id]%15<=8){if(t>=8&&t<=11)g=220;else if(t>=13&&t<=17||t>=22)g=65+max(0.,fair[id])*.37;else g=20;}if(id==96)g=300;if(id==128)g=400;if(id==150)g=650;if(id==126)g=650;}
    if(mode>=4){if(id==196||id==421)g+=450;if(id==229)g+=420;if(id==198)g+=210;}
    v.bonus=q.bonus+g;v.rank=v.account+v.bonus*(mode==1||mode==5?1.9:mode==2?.78:1.3)
      +(mode>=4?145:55)*w.shoe+165*w.fly+75*w.k[0]+145*w.k[1]+140*w.k[2]+min(22,w.atk)*105+min(21,w.def)*80
      +min(1400,w.hp)*.13-max(0,380-w.hp)*.85+(w.done[126]?0:min(2000,w.hp)*.18)+min(40,w.gold)*5;
    v.rank+=mixer(v.shape+seed+w.pos)%78;
    u64 h=mixer(v.shape)^mixer(w.pos+256ull*(w.shoe+16*(w.fly+2*(w.k[0]+4*(w.k[1]+4*(w.k[2]+4*(w.gold/3+200*(w.ev%5))))))));
    auto[it,ins]=dupe.emplace(h,all.size());if(ins)all.push_back(move(v));else if(v.rank>all[it->second].rank)all[it->second]=move(v);
   };
   for(int id:goals){int t=gtype[id],p=gc[id];if(s.done[id]||s.m[p]!=t||stage[id]&&!s.done[p])continue;if(t<7&&!s.k[t-4])continue;
    if(t>=8&&t<=12&&s.gold<(t<=9?(stage[id]?6:3):t<=11?20:1))continue;if(t>=22&&fight(t,s)>=INF)continue;
    if(t==33&&s.atk<(mode==3?17:20))continue;if(t==30&&s.def<20)continue;
    auto a=pathTo(s,n,p);offer(id,a);if(a.stand>=0&&t>=13&&t<=21){a.kind=2;a.extra=zone[n.v][p];offer(id,a);}}
   for(int k=0;k<4;k++){if(k<3&&s.k[k]>=2||k==3&&s.hp>=900||s.gold<sale[k])continue;int id=k==3?546:450+32*k;if(k<3)while(s.done[id])id++;
    auto x=pathTo(s,n,216),y=pathTo(s,n,6);offer(id,x);if(x.stand!=y.stand)offer(id,y);}
  }
  vector<int>idx(all.size());iota(idx.begin(),idx.end(),0);sort(idx.begin(),idx.end(),[&](int i,int j){return all[i].rank>all[j].rank;});
  beam.clear();unordered_map<u64,int>same;unordered_map<int,int>bins;for(int i:idx){auto&v=all[i];auto&s=v.s;int region=s.pos%15/4+4*(s.pos/15/4);
   int bin=region+16*(min(4,s.k[1]+2*s.k[0])+5*(s.atk-10+18*(s.def-10+18*!!s.done[150])));
   if(same[v.shape]>=max(4,width/180)||bins[bin]>=max(20,width/24))continue;same[v.shape]++;bins[bin]++;int k=links.size();links.push_back({v.tr,v.m});v.tr=k;beam.push_back(move(v));if((int)beam.size()>=width)break;}
  if(depth%12==11)cerr<<"depth "<<depth+1<<" stage "<<stagePool.size()<<" completion "<<best<<"\n";
 }
}
