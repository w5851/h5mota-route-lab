// Rebuild alternative entrances together with their approach, return path
// and merchant stops. An individual door deletion often makes a perfectly
// useful branch unreachable until three or four other decisions also move.
#define QIYUE_PROCURE_LIBRARY
#include "procure.cpp"
struct Spec{Order p;int score=-INF,hp=-INF,slack=0,where=-1,done=0;};
u64 tagPlan(const Order&p){u64 h=17;for(int j:p)h=mixer(h^(j+250));return h;}
int tested=0,completeCount=0,best=-INF;string outbase;Order recordPlan;
unordered_map<u64,tuple<int,int,int,int>> saved;
Spec assess(Order p){
 Spec x;x.p=move(p);auto hash=tagPlan(x.p);auto f=saved.find(hash);if(f!=saved.end()){tie(x.score,x.hp,x.where,x.slack)=f->second;return x;}
 tested++;Order raw;int left=0,debt=0;if(expand(x.p,raw,left,debt)){auto r=solve(raw);x.slack=debt;
  if(r.complete){completeCount++;x.hp=r.score;x.score=r.score+min(4,left)*28-debt*125+min(0,r.minHP-1)*2;
   if(debt==0&&r.score>best){auto real=realSolve(raw);if(real.complete&&real.score>best){best=real.score;recordPlan=x.p;
     auto check=realSolve(raw,outbase);if(check.score!=best)throw runtime_error("exact reconstruction mismatch");cerr<<tested<<" feasible HP "<<best<<"\n";}}}
  else if(r.at>=0&&r.at<(int)raw.size()){int id=raw[r.at];if(id>=450){int i=r.at;while(i<(int)raw.size()&&raw[i]>=450)i++;id=i<(int)raw.size()?raw[i]:BOSS;}
   auto it=find(x.p.begin(),x.p.end(),id);x.where=it-x.p.begin();x.score=-150000+(int)(12500.*r.at/raw.size());}
 }
 if(saved.size()>480000)saved.clear();saved[hash]={x.score,x.hp,x.where,x.slack};return x;
}
void eraseId(Order&p,int id){auto it=find(p.begin(),p.end(),id);if(it!=p.end())p.erase(it);}
void place(Order&p,const Order&group,int before){if(find(group.begin(),group.end(),before)!=group.end())return;
 for(int id:group)eraseId(p,id);auto it=find(p.begin(),p.end(),before);if(it==p.end())it=p.end()-1;p.insert(it,group.begin(),group.end());}
Order existing(const Order&p,const Order&g){Order a;for(int i:g)if(find(p.begin(),p.end(),i)!=p.end())a.push_back(i);return a;}
void injectshop(Order&p,int before){auto it=find(p.begin(),p.end(),before);if(it!=p.end()&&(it==p.begin()||it[-1]>=0))p.insert(it,-1);}
void structured(Order&p,int t){
 if(t==0){ // No yellow door in the isolated southwest shop pocket.
  eraseId(p,197);if(ri(3)==0){eraseId(p,198);eraseId(p,213);if(ri(2))eraseId(p,199);}
  int anchor=(int[]){154,96,51,199,198,229,128}[ri(7)];if(ri(3)==0){place(p,{167},anchor);injectshop(p,167);}
  Order g=ri(2)?Order{151,165,150,210,211,196,421}:Order{165,150,151,210,196,421,211};place(p,g,anchor);
 }else if(t==1){ // Back of northwest attack stall via jump from (3,3).
  eraseId(p,19);int anc=(int[]){81,84,51,36,96,229,128,208,198,65}[ri(10)];
  Order g={50,49,48,3,4,229,17};if(ri(3)==0)g={50,49,48,17,3,4,229};
  if(ri(2))g.insert(g.begin(),65);if(ri(2)){g.push_back(47);g.push_back(64);}
  place(p,g,anc);if(ri(2))injectshop(p,g.front());
 }else if(t==2){ // Access the north merchant and the northwest bat from above.
  eraseId(p,51);if(ri(6))eraseId(p,52);int anc=(int[]){48,17,3,229,208,128,83,96}[ri(8)];
  if(ri(2))place(p,{20,21,36},anc);else place(p,{21,20,36},anc);
 }else if(t==3){ // Attack 20 before red king; funding and access change alongside it.
  int mark=(int[]){199,197,150,198,154,51,96,421,165,93,36}[ri(11)];
  place(p,{128},mark);if(ri(3))place(p,{229},(int[]){17,81,128,51,3}[ri(5)]);
  if(ri(2))place(p,{93,94,319},(int[]){4,126,128,199,51}[ri(5)]);
  if(ri(2))place(p,existing(p,{159,147,162,101}),(int[]){4,126,93,319,128,229}[ri(6)]);
 }else if(t==4){ // Take the coin over the skeleton, then earn double gold for it.
  place(p,{218},(int[]){221,126,143,199,128,94}[ri(6)]);
  if(ri(2))place(p,{186},(int[]){185,169,123,98}[ri(4)]);
  if(ri(2))place(p,{154},(int[]){138,123,98,218}[ri(4)]);
 }else if(t==5){ // Southeast by the cheap yellow door, in either direction.
  int mark=(int[]){128,96,150,51,65,229,86,89,44,38,147,98}[ri(12)];
  Order g=ri(2)?Order{147,148,149,134,163,164,179,193,208,223,224,177,132,162}:Order{147,148,163,177,132,162,149,134,164,179,193,208,223,224};
  place(p,g,mark);if(ri(3))injectshop(p,(int[]){147,148,189,128,221}[ri(5)]);
 }else if(t==6){ // Enter the top right via the central red door.
  eraseId(p,44);if(ri(2))eraseId(p,58);int mark=(int[]){38,86,104,73,208,59,69,150}[ri(8)];
  Order g={40,25,26,11,236,12,13,14,239,29,43};if(ri(3)==0)g.push_back(42);place(p,g,mark);injectshop(p,(int[]){40,128,19,96,220,65}[ri(6)]);
 }else if(t==7){ // Different combinations of costly vampire and flank rooms.
  int k=ri(6);if(k==0){eraseId(p,198);eraseId(p,213);}if(k==1){eraseId(p,47);eraseId(p,52);}if(k==2){eraseId(p,87);}
  if(k==3){eraseId(p,69);eraseId(p,54);}if(k==4){place(p,{42},(int[]){43,44,14,29}[ri(4)]);}
  if(k==5){eraseId(p,19);if(ri(2))eraseId(p,65);place(p,{63},(int[]){48,49,50,65}[ri(4)]);injectshop(p,63);}
 }else if(t==8){
  int a=(int[]){65,229,126,128,98,150,199,197,96,159,84,19}[ri(12)];
  Order g=ri(2)?Order{93,94,319,78}:ri(2)?Order{51,36,21,20}:ri(2)?Order{159,147,162}:Order{48,47,64};
  place(p,g,a);if(ri(4)==0)injectshop(p,g.front());
 }else if(t==9){
  int a=(int[]){65,229,126,128,98,150,199,197,96,159,84,19}[ri(12)];
  Order g=ri(2)?Order{199,198,213}:ri(2)?Order{165,150,151}:ri(2)?Order{196,421,211,210}:Order{4,229,17,3};place(p,g,a);
 }else if(t==10){
  int a=(int[]){126,93,128,21,198,86,159,98,220,151}[ri(10)],b=(int[]){61,81,82,110,114,141,142,143,221,137,75,64,20}[ri(13)];place(p,{b},a);
 }else if(t==11){
  int a=(int[]){65,229,126,128,98,150,199,197,96,159,84,19,319,147,165,48,21}[ri(17)];
  injectshop(p,a);if(ri(2)){auto it=find(p.begin(),p.end(),a);if(it!=p.begin()&&it!=p.end()&&it[-1]==-1)it[-1]=-1-ri(4);}
 }else adjustment(p);
}
void repair(Order&p,int at){int n=p.size()-1;if(at<0||at>=n){structured(p,ri(12));return;}int stuck=p[at],mode=ri(10);
 if(mode<3){int j=min(n,at+1+(int)ri(min(18,n-at)));int v=p[at];p.erase(p.begin()+at);p.insert(p.begin()+j-1,v);}
 else if(mode<6){int a=max(0,at-8),b=min(n,at+40);int j=a+ri(max(1,b-a));if(j==at)return;int g=coord(stuck);
  if(g>=0&&ri(4))for(int k=0;k<5;k++){int u=a+ri(max(1,b-a));if(u!=at&&coord(p[u])>=0&&(coord(p[j])<0||manh(g,coord(p[u]))<manh(g,coord(p[j]))))j=u;}
  if(p[j]>=0)place(p,{p[j]},stuck);}
 else if(mode==6)injectshop(p,stuck);else if(mode==7){int near=coord(stuck);vector<int> z;for(int j:base)if(j<225&&raw[j]>=4&&raw[j]<=6&&near>=0&&manh(near,j)<5&&find(p.begin(),p.end(),j)==p.end())z.push_back(j);
  if(!z.empty()){int i=z[ri(z.size())];place(p,{i},stuck);if(ri(2))injectshop(p,i);}}
 else structured(p,ri(12));
}
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));int total=stoi(av[3]);outbase=av[4];qGoldAllowance=ac>5?stoi(av[5]):6;qHpFloor=ac>6?-stoi(av[6]):-320;
 auto root=assess(compress(av[1]));vector<Spec> bank{root};auto cur=root,peak=root;int completeSeed=0;for(int i=0;i<total;i++){
  if(i%195==0){auto &seed=ri(2)?peak:bank[ri(bank.size())];cur=seed;
   Order p=seed.p;int nn=1+ri(3);while(nn--)structured(p,ri(12));cur=assess(move(p));}
  Order p=cur.p;if(cur.hp<=-INF&&ri(100)<80)repair(p,cur.where);else if(ri(100)<63)structured(p,ri(12));else adjustment(p);
  auto w=assess(move(p));double temp=220*pow(.11,(i%195)/195.);
  if(w.score>=cur.score||ri(100000)<100000*exp((w.score-cur.score)/temp))cur=w;
  if(w.hp>-INF){if(w.score>peak.score)peak=w;if(i%11==0||w.score>root.score){bool newval=true;for(auto&x:bank)if(x.hp==w.hp&&x.slack==w.slack){newval=false;break;}
    if(newval){if(bank.size()<27)bank.push_back(w);else{int j=ri(bank.size());if(bank[j].score<w.score||ri(16)==0)bank[j]=w;}}}}
  if(i%25000==24999)cerr<<"rounds "<<i+1<<" distinct "<<tested<<" complete "<<completeCount<<" HP "<<best<<"\n";
 }return 0;}
