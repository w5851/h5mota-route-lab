// Keep distinct openings and reconnect them to known complete continuations.
#define QIYUE_FLEX_LIBRARY
#include "flex.cpp"
Order mixOrder(const Order&a,const Order&b,int mode){
 bool keep[NT]={};int n=a.size();int p=ri(n),q=ri(n);if(p>q)swap(p,q);
 int x=ri(15),y=ri(15),radius=2+ri(7);
 if(mode==0){int ends[]={COIN,126,98,96,128,150,89};auto it=find(a.begin(),a.end(),ends[ri(7)]);p=min(n,int(it-a.begin())+ri(16)-6);p=max(0,p);for(int i=0;i<p;i++)keep[a[i]]=true;}
 else if(mode==1){for(int i=0;i<p;i++)keep[a[i]]=true;}
 else if(mode==2){for(int i=p;i<=q;i++)keep[a[i]]=true;}
 else{for(int id:a){int g=gc[id];if(g>=0&&abs(g%15-x)+abs(g/15-y)<=radius)keep[id]=true;}}
 Order as,bs,o;bool seen[NT]={};
 for(int id:a)if(keep[id]&&!seen[id]){as.push_back(id);seen[id]=true;}for(int id:b)if(!seen[id]){bs.push_back(id);seen[id]=true;}
 if(mode<2||ri(5)==0){o=as;o.insert(o.end(),bs.begin(),bs.end());}
 else if(mode==2||a.size()!=b.size()){int loc=ri(bs.size()+1);o=bs;o.insert(o.begin()+loc,as.begin(),as.end());}
 else{int i=0,j=0;for(int id:b)o.push_back(keep[id]?as[i++]:bs[j++]);}
 return o;
}
int descriptor(const Rec&r,int mode){
 switch(mode){
  case 0:return min(9,r.paid/4)*12+min(11,r.coinStep/7);
  case 1:return min(18,r.paid/5)*14+min(13,max(0,r.greenStep-r.coinStep+30)/5);
  case 2:return min(14,r.redCost/500)*72+min(71,r.vampire/45);
  case 3:return min(54,r.heal)*65+min(64,r.walk/140);
  case 4:return r.earlyBag*250+r.earlyGear*55+min(54,r.paid/3);
  default:return min(30,r.paid/3)*64+min(63,r.walk/115);
 }
}
struct Place{int k;Rec x;};
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));int lim=stoi(av[3]);string out=av[4];
 shoeFee=ac>5?stoi(av[5]):250;slack=ac>6?stoi(av[6]):0;flyFee=shoeFee*2;changeWorth=35;
 vector<Order> templates;vector<Rec> bank;unordered_map<u64,int> slots;vector<int> winners;Rec best;
 auto record=[&](Rec x){
  if(x.seq.empty())return;int objective=x.value>=900000?1000000+x.hp+min(0,x.pre-1)*4:x.value;
  int inc=best.value>=900000?1000000+best.hp+min(0,best.pre-1)*4:best.value;
  if(objective>inc||best.o.empty()){best=x;saveFlex(out,best);cerr<<"best "<<best.hp<<" min "<<best.pre<<" early "<<best.paid<<" red "<<best.redCost<<" walk "<<best.walk<<" heals "<<best.heal<<"\n";}
  if(x.value<900000)return;for(int m=0;m<6;m++){u64 key=m*10000+descriptor(x,m);auto [p,insert]=slots.emplace(key,bank.size());
   if(insert)bank.push_back(x);else if(x.value>bank[p->second].value)bank[p->second]=x;}
 };
 auto run=[&](Order o){auto x=simulate(o);x.o=move(o);return x;};
 Order primary=start(av[1]);record(run(primary));templates.push_back(primary);
 for(auto&e:filesystem::directory_iterator("target/qiyue-max")){auto pa=e.path();auto name=pa.filename().string();
  if(pa.extension()==".seed"){ifstream f(pa);Order a;string tok;bool s[NT]={};while(f>>tok){if(!isdigit(tok[0]))continue;int id=stoi(tok);if(id<NT&&!s[id]){a.push_back(id);s[id]=true;}}if(a.size()>18)templates.push_back(a);}
  else if(pa.extension()==".txt"&&(name.rfind("run",0)==0||name.rfind("flex",0)==0)){auto r=start(pa.string());templates.push_back(r);record(run(r));}
 }
 for(int i=0;i<1800;i++){auto&a=templates[ri(templates.size())];auto o=mixOrder(a,primary,ri(4));record(run(move(o)));}
 if(bank.empty()){cerr<<"no full seeds\n";return 3;}
 for(int it=0;it<lim;){
  int p=ri(bank.size());if(ri(100)<65){for(int k=0;k<2+ri(9);k++){int z=ri(bank.size());if(bank[z].value>bank[p].value)p=z;}}
  Rec cur=ri(100)<16?best:bank[p];int v=ri(100);
  if(v<44){const auto& a=ri(100)<67?bank[ri(bank.size())].o:templates[ri(templates.size())];auto x=run(mixOrder(a,cur.o,ri(4)));if(x.value>=900000)cur=move(x);}
  else if(v<75){auto o=cur.o;int k=2+ri(15);while(k--)change(o,cur.seq);auto x=run(move(o));if(x.value>=900000)cur=move(x);}
  int rounds=150+ri(1100),style=ri(8);double top=15+ri(500);
  auto fit=[&](const Rec&r){int extra=style==0?-r.redCost:style==1?-r.paid*55:style==2?-r.vampire:style==3?-r.walk/2:style==4?r.heal*100:style==5?-r.coinStep*15:0;return r.value+extra;};
  for(int j=0;j<rounds;j++,it++){auto o=cur.o;change(o,cur.seq);if(ri(12)==0)change(o,cur.seq);auto x=run(move(o));
   if(x.value>=900000){int gap=fit(x)-fit(cur);double temp=top*pow(.03,double(j)/rounds);
    if(gap>=0||double(ri(1000000))/1e6<exp(gap/temp)){cur=move(x);if(ri(14)==0){auto o=cur.o;normalize(o,cur.seq);auto n=run(move(o));if(fit(n)>=fit(cur))cur=move(n);}record(cur);}
   }
  }
 }
}
