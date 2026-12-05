// Compact priority-list search. Bulk healing, optional detours and legal fallback
// are decisions. The score only becomes evidence after a fresh native replay.
#define main priority_search_main
#include "search.cpp"
#undef main
constexpr int CASH=592;int shoeFee=265,flyFee=490,slack=0,changeWorth=35,minRedAttack=0;
struct Rec{Order o,seq;int hp=-INF,value=-INF,pre=-INF,paid=0,redCost=0,walk=0,coinStep=0,heal=0,greenStep=0,vampire=0,earlyBag=0,earlyGear=0;};
bool safe(const State&s,int id,const Nav&n,const Path&a){
 if(a.stand<0)return false;int h=s.hp-n.loss[a.stand];if(h<=slack)return false;int t=gtype[id];
 if(t>=22&&t<=33){int cost=fight(t,s);if(t==26)cost+=int(floor(max(0,h)*.3))-int(floor(max(0,s.hp)*.3));h-=cost;}
 if(t>=13&&t<=16)h+=pot[t];if(t==21)h*=2;return h-a.extra>slack;
}
void use(State&s,int id,const Nav&n,const Path&p,Log*l){
 if(id>=546){int k=id==CASH?s.gold/5:1;
  if(k==0)return;
  for(int j=0;j<k;j++){int rawId=546+s.treas++;if(rawId>=NT)throw runtime_error("heal cap");
   if(!j)apply(s,rawId,n,p,l);else{
    s.health(200);s.spent+=5;s.gold-=5;s.ng++;
    if(l){l->keys.push_back(dr[p.dir]);l->keys.push_back("choose4");l->keys.push_back("choose5");l->actions.push_back(rawId);
     l->snapshots.push_back({(int)l->keys.size(),s.pos,s.hp,s.atk,s.def,s.gold,s.k[0],s.k[1],s.k[2],s.shoe,s.fly,s.ev});}
   }
  }
 }else apply(s,id,n,p,l);
}
Rec simulateFrom(const Order&o,State s,Log*l=nullptr){
 Rec ret;ret.seq.reserve(155);bool used[NT]={};vector<int> live;live.reserve(o.size());
 for(int id:o){if(id<546&&s.done[id]){used[id]=true;continue;}live.push_back(id);}
 for(int p=0;p<450;p++)if(s.done[p])used[p]=true;
 for(int iter=0;iter<210;iter++){
  auto&n=navFor(s,shoeFee,flyFee);int pick=-1;Path best;int next=-1,id=-1;
  for(int j=0;j<(int)live.size();j++){int u=live[j],t=gtype[u],p=gc[u];
   if(t<35){if(s.m[p]!=t||(stage[u]&&!used[p]))continue;
    if(t<7&&!s.k[t-4])continue;
    if(t>=8&&t<=12&&s.gold<(t<=9?(stage[u]?6:3):t<=11?20:1))continue;
    if(t>=22&&fight(t,s)>=INF)continue;
    if(t==33&&s.atk<minRedAttack)continue;
    if(!s.done[126]&&((t==9&&s.def>=26)||(t==11&&s.def+5>=27)))continue;
    if((t==34||t==21)&&(s.atk+s.def<54||(t==34&&!s.water)))continue;
   }else {int k=t-35;if(s.gold<sale[k]||(k<3&&s.k[k]>=3))continue;
    if(t==38&&u!=CASH&&s.hp>2300)continue;
    if(u==CASH&&s.atk+s.def<54)continue;
   }
   int next=-1;for(int k=j+1;k<min(j+7,(int)live.size());k++)if(gc[live[k]]>=0){next=gc[live[k]];break;}
   Path a;if(t>=35){auto x=pathTo(s,n,6,next),y=pathTo(s,n,216,next);a=x.score<y.score?x:y;}else a=pathTo(s,n,p,next);
   if(!safe(s,u,n,a))continue;
   if(t==21&&s.gold>=5&&!s.water&&!used[CASH]){
    auto x=pathTo(s,n,6,SP),y=pathTo(s,n,216,SP);auto c=x.score<y.score?x:y;
    if(c.stand>=0&&s.gold/5*200>2*n.loss[c.stand]+35&&safe(s,CASH,n,c)){
     auto w=find(live.begin(),live.end(),CASH);if(w!=live.end()){pick=w-live.begin();id=CASH;best=c;break;}
    }
   }
   best=a;pick=j;id=u;break;
  }
  if(pick<0)break;live.erase(live.begin()+pick);used[id]=true;
  if(!s.coin){int t=gtype[id];if(t>=22&&t<=34)ret.paid+=mnReward[t];if(t==17)ret.earlyBag++;if(t==10||t==11)ret.earlyGear++;}if(id==COIN)ret.coinStep=iter;
  if(id==126)ret.greenStep=iter;if(id==128)ret.redCost=fight(33,s);if(gtype[id]==26)ret.vampire+=int(floor(max(0,s.hp-n.loss[best.stand])*.3));
  ret.seq.push_back(id);use(s,id,n,best,l);if(s.won)break;
 }
 ret.hp=s.hp;ret.pre=s.beforeMin;ret.walk=s.dmgWalk;ret.heal=s.treas;
 ret.value=s.won?1000000+s.hp+changeWorth*min(s.gold,4)+min(0,s.beforeMin-1)*3:
 (s.atk+s.def-20)*5100+900*!!s.done[126]+s.hp/2+s.gold*5+s.ng;
 return ret;
}
Rec simulate(const Order&o,Log*l=nullptr){return simulateFrom(o,State{},l);}
void saveFlex(const string&out,const Rec&r){Log l;auto ck=simulate(r.o,&l);int hp=ck.hp;
 ofstream file(out+".txt");auto&last=l.snapshots.back();file<<ck.value<<" "<<(l.actions.back()==BOSS)<<" "<<hp<<' '<<min(hp,ck.pre)<<' '<<last[3]<<' '<<last[4]<<" 0 0 "<<last[5]<<'\n';
 for(auto&k:l.keys)file<<k<<' ';file<<'\n';for(int i=0;i<(int)l.actions.size();i++){file<<l.actions[i];for(int z:l.snapshots[i])file<<' '<<z;file<<'\n';}
 ofstream ord(out+".ord");for(int id:r.o)ord<<id<<' ';ord<<'\n';
}
Order start(string file){
 ifstream f(file);string l;getline(f,l);bool txt=file.size()>4&&file.substr(file.size()-4)==".txt";Order seq;bool used[NT]={};int nh=0;
 auto add=[&](int id){if(id<NT&&!used[id]){seq.push_back(id);used[id]=true;}};
 if(txt){getline(f,l);vector<pair<int,int>> a;while(getline(f,l)){istringstream in(l);int id;in>>id;if(id>=546&&!a.empty()&&a.back().first>=546)a.back().second++;else a.push_back({id,1});}
  for(auto p:a)if(p.first<546)add(p.first);else if(p.second>=8)add(CASH);else for(int i=0;i<p.second&&nh<6;i++)add(546+nh++);
 }else{istringstream in(l);int i;while(in>>i)add(i);}
 Order rest;for(int id:base)if(!used[id]&&id<546)rest.push_back(id);shuffle(rest.begin(),rest.end(),rng);
 for(int id:rest)add(id);for(int i=0;i<6;i++)add(546+i);add(CASH);return seq;
}
void change(Order&o,const Order&seq){int boss=find(o.begin(),o.end(),BOSS)-o.begin(),n=o.size(),m=seq.size();
 int op=ri(100);bool cut[NT]={};
 if(op<29){int a=ri(m),len=op<13?1:op<23?2+ri(4):5+ri(10);for(int j=a;j<min(m,a+len);j++)cut[seq[j]]=true;}
 else if(op<44){int id=seq[ri(m)],p=gc[id],radius=1+ri(5);if(p<0)return;int a=ri(m),b=ri(m);if(a>b)swap(a,b);if(ri(3)==0){a=0;b=m-1;}for(int j=a;j<=b;j++)if(gc[seq[j]]>=0&&manh(p,gc[seq[j]])<=radius)cut[seq[j]]=true;}
 else if(op<54){int i=ri(n);if(boss+1<n&&ri(2))i=boss+1+ri(n-boss-1);cut[o[i]]=true;}
 else if(op<64){int i=ri(m),j=min(m-1,max(0,i+ri(27)-13));auto a=find(o.begin(),o.end(),seq[i]),b=find(o.begin(),o.end(),seq[j]);iter_swap(a,b);return;}
 else if(op<73){int i=ri(n);if(ri(3))i=find(o.begin(),o.end(),seq[ri(m)])-o.begin();int j=clamp(i+(ri(2)?1:-1)*(1+ri(14)),0,n-1);swap(o[i],o[j]);return;}
 else if(op<83){int p=gc[seq[ri(m)]];if(p<0)return;int rad=1+ri(4);for(int id:o)if(gc[id]>=0&&manh(p,gc[id])<=rad&&ri(8))cut[id]=true;}
 else if(op<90){int t=ri(4),i=ri(m),num=1+ri(5);for(int j=i;j<m&&num;j++)if(gtype[seq[j]]==35+t){cut[seq[j]]=true;num--;}}
 else {targeted(o);return;}
 Order a,b;for(int id:o)(cut[id]?a:b).push_back(id);if(a.empty())return;
 if(a.size()>1&&ri(6)==0)reverse(a.begin(),a.end());
 int pos=ri(b.size()+1),p=gc[a[0]];if(p>=0&&ri(100)<57){int ds=999;for(int k=0;k<9;k++){int j=ri(b.size());int q=gc[b[j]];if(q>=0&&manh(p,q)<ds){pos=j+ri(2);ds=manh(p,q);}}}
 b.insert(b.begin()+pos,a.begin(),a.end());o=move(b);
}
#ifndef QIYUE_FLEX_LIBRARY
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();int seed=stoi(av[2]),lim=stoi(av[3]);rng.seed(seed);string out=av[4];
 if(ac>5)shoeFee=stoi(av[5]);if(ac>6)slack=stoi(av[6]);if(ac>7)changeWorth=stoi(av[7]);
 int period=ac>8?stoi(av[8]):16000;double top=ac>9?stod(av[9]):150;flyFee=2*shoeFee;
 Order o=start(av[1]);auto best=simulate(o);best.o=o;auto cur=best;saveFlex(out,best);
 Rec real=best;
 for(int it=1;it<=lim;it++){if(it%period==0){cur=best;for(int j=0;j<1+ri(5);j++)change(cur.o,cur.seq);auto x=simulate(cur.o);if(x.value>best.value-6000){x.o=cur.o;cur=move(x);}else cur=best;}
  auto v=cur.o;int nn=1+(ri(16)==0?1+ri(4):0);while(nn--)change(v,cur.seq);auto r=simulate(v);
  double temp=top*pow(.012,double(it%period)/period);
  if(r.value>=cur.value||double(ri(1000000))/1e6<exp(double(r.value-cur.value)/temp)){
   r.o=move(v);cur=move(r);
   if(ri(28)==0){auto n=cur.o;normalize(n,cur.seq);auto x=simulate(n);if(x.value>=cur.value){x.o=move(n);cur=move(x);}}
   if(cur.value>best.value)best=cur;
   int vcur=cur.hp+min(0,cur.pre-1)*5,vr=real.hp+min(0,real.pre-1)*5;
   if((cur.value>=900000&&(real.value<900000||vcur>vr))||(real.value<900000&&cur.value>real.value)){real=cur;saveFlex(out,real);}
  }
  if(it%50000==0)cerr<<it<<" "<<out<<" value "<<best.value<<" HP "<<real.hp<<" min "<<real.pre<<"\n";
 }
}
#endif
