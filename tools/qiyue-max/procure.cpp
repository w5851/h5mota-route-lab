// Evolve explicit itineraries with exact movement DP and door-dependent key purchases.
#define QIYUE_EXACT_LIBRARY
#define QIYUE_EXACT_PREFIX_CACHE
#include "exact.cpp"
const int ALL=-100;
Order compress(const string&file){
 Order o;auto src=readSteps(file);for(size_t i=0;i<src.size();){int u=src[i++];if(u<450){o.push_back(u);continue;}
  int h=u>=546;while(i<src.size()&&src[i]>=450)h+=src[i++]>=546;
  o.push_back(h>=7?ALL:-1-h);
 }return o;
}
struct Shopping{array<int,3> buy{};int delta=0;};
bool expand(const Order&o,Order&rawSeq,int&left,int&debt){
 const int n=(int)o.size();if(!n||o.back()!=BOSS||n>211)return false;
 Shopping line[215];int k[3]={},coin=0,a=10,d=10;bool seen[N]={};
 for(int i=0;i<n;i++){int id=o[i];
  if(id<0){int available[3]={k[0],k[1],k[2]};auto &b=line[i].buy;
   for(int j=i+1;j<n&&o[j]>=0;j++){int t=gtype[o[j]];if(t==18)available[1]++;if(t>=4&&t<=6&&--available[t-4]<0){available[t-4]=0;b[t-4]++;}}
   for(int z=0;z<3;z++){k[z]+=b[z];line[i].delta-=sale[z]*b[z];}
   continue;
  }
  int t=gtype[id];if(stage[id]&&!seen[gc[id]])return false;seen[gc[id]]=true;
  if(t>=4&&t<=6&&--k[t-4]<0)return false;if(t==18)k[1]++;
  if(t>=8&&t<=12){line[i].delta=-goalPrice(t,id);if(t==8)a++;if(t==9)d++;if(t==10)a+=5;if(t==11)d+=5;}
  if(t==20)coin=1;if(t==17)line[i].delta=10;if(t>=22&&t<=34){
   if(((t==29||t==32)&&a<=d)||(t==31&&a<=16)||(t==33&&a<=10)||(t==34&&(a!=27||d!=27)))return false;
   line[i].delta=mnReward[t]*(1+coin);}
 }
 int need[216]={};for(int i=n-1;i>=0;i--)need[i]=max(0,need[i+1]-line[i].delta);debt=max(0,need[0]-5);if(debt>qGoldAllowance)return false;
 int money=5,types[4]={};rawSeq.clear();
 for(int i=0;i<n;i++){int id=o[i];money+=line[i].delta;
  if(id>=0){rawSeq.push_back(id);continue;}
  for(int z=0;z<3;z++)for(int j=0;j<line[i].buy[z];j++){if(types[z]>=32)return false;rawSeq.push_back(450+32*z+types[z]++);}
  int maxhp=max(0,min(51-types[3],(money-need[i+1])/5)),h=id==ALL?maxhp:min(-1-id,maxhp);
  money-=h*5;while(h--)rawSeq.push_back(546+types[3]++);
 }
 left=money;return true;
}
struct Itin{Order plan,raw;int hp=-INF,value=-INF,left=0,debt=0,low=0;};
struct Memo{u64 tag;int hp,low;};static Memo memo[1<<19];
int goldVal=36,debtPrice=100,lifePrice=2;
Itin calc(Order plan){
 Itin q;q.plan=move(plan);if(!expand(q.plan,q.raw,q.left,q.debt))return q;u64 h=5241;for(int id:q.raw)h=mixer(h^(id+20));
 auto &c=memo[h&((1<<19)-1)];if(c.tag==h){q.hp=c.hp;q.low=c.low;}else{auto x=solve(q.raw);q.hp=x.complete?x.score:-INF;q.low=x.minHP;c={h,q.hp,q.low};}
 if(q.hp>-INF)q.value=q.hp+min(q.left,4)*goldVal-debtPrice*q.debt+min(q.low-1,0)*lifePrice;return q;
}
Exact realSolve(const Order&o,const string&out=""){int g=qGoldAllowance,h=qHpFloor;qGoldAllowance=qHpFloor=0;auto r=solve(o,out);qGoldAllowance=g;qHpFloor=h;return r;}
int coord(int id){return id<0?-1:gc[id];}
void adjustment(Order&o){
 int n=o.size()-1,r=ri(100),i=ri(n),j=ri(n),op=o[i],t=op<0?35:gtype[op];
 auto relocate=[&](int a,int len,int pos){if(pos>=a&&pos<=a+len)return;Order part(o.begin()+a,o.begin()+a+len);
  o.erase(o.begin()+a,o.begin()+a+len);if(pos>a)pos-=len;o.insert(o.begin()+pos,part.begin(),part.end());};
 auto nearby=[&](int id){int p=coord(id),best=INF,idx=ri(n);if(p<0)return idx;
  for(int k=0;k<3+ri(15);k++){int j=ri(n),g=coord(o[j]);if(g>=0&&manh(p,g)<best){best=manh(p,g);idx=j+ri(2);}}return idx;};
 if(r<16){int span=ri(100)<65?9:37;int dest=clamp(i+ri(2*span+1)-span,0,n);relocate(i,1,dest);}
 else if(r<28){relocate(i,min(n-i,1+ri(ri(2)?5:13)),ri(2)?nearby(op):j);}
 else if(r<39){if(ri(2))j=clamp(i+ri(17)-8,0,n-1);swap(o[i],o[j]);}
 else if(r<46){if(i>j)swap(i,j);if(ri(5))j=min(j,i+1+ri(8));reverse(o.begin()+i,o.begin()+j+1);}
 else if(r<55){if(t>=4&&t<=6||t==12||t==18||t>=22&&t<=29||op<0||t>=13&&t<=16)o.erase(o.begin()+i);}
 else if(r<69){
  int id=ri(N),tt=raw[id];if(tt<=3||tt==7||find(o.begin(),o.end(),id)!=o.end())return;
  o.insert(o.begin()+nearby(id),id);
 }else if(r<80){
  vector<int> shops;for(int k=0;k<n;k++)if(o[k]<0)shops.push_back(k);
  if(shops.empty()||ri(5)==0){if(shops.size()<13)o.insert(o.begin()+j,ri(4)?-1:ALL);}
  else{i=shops[ri(shops.size())];int v=ri(7);if(v<3)o[i]=v==0?ALL:-1-ri(6);else if(v<6)relocate(i,1,clamp(i+ri(41)-20,0,n));else o.erase(o.begin()+i);}
 }else if(r<88){int g=coord(op);if(g<0)return;int radius=1+ri(4),l=ri(n),end=ri(n);if(l>end)swap(l,end);if(ri(3)==0){l=0;end=n-1;}
  Order cut,rem;for(int v=0;v<n;v++){int p=coord(o[v]);bool sel=v>=l&&v<=end&&p>=0&&manh(g,p)<=radius;(sel?cut:rem).push_back(o[v]);}
  if(cut.empty())return;int pos=ri(rem.size()+1);rem.insert(rem.begin()+pos,cut.begin(),cut.end());rem.push_back(BOSS);o=move(rem);
 }else if(r<95){int ids[]={128,126,98,96,220,229,94,319,150,89,8,42,21,86,93,198,114};int id=ids[ri(16)];auto it=find(o.begin(),o.end(),id);
  if(it==o.end())o.insert(o.begin()+nearby(id),id);else relocate(it-o.begin(),1,j);}
 else {int id=o[i];if(coord(id)<0)return;int p=coord(id);Order cut,rem;int range=ri(3)+1;
  for(int k=0;k<n;k++){int g=coord(o[k]);if(g>=0&&manh(p,g)<=range&&abs(k-i)<20)cut.push_back(o[k]);else rem.push_back(o[k]);}
  int at=ri(rem.size()+1);rem.insert(rem.begin()+at,cut.begin(),cut.end());rem.push_back(BOSS);o=move(rem);}
}
#ifndef QIYUE_PROCURE_LIBRARY
int main(int ac,char**av){if(ac<5)return 2;init();loadbase();rng.seed(stoul(av[2]));int maxit=stoi(av[3]);string out=av[4];int period=ac>5?stoi(av[5]):20000;double top=ac>6?stod(av[6]):170;if(ac>7)goldVal=stoi(av[7]);
 if(ac>8)qGoldAllowance=stoi(av[8]);if(ac>9)qHpFloor=-stoi(av[9]);if(ac>10)debtPrice=stoi(av[10]);if(ac>11)lifePrice=stoi(av[11]);
 auto best=calc(compress(av[1]));if(best.hp<=-INF){cerr<<"illegal seed "<<av[1]<<"\n";return 3;}auto cur=best,real=best;auto initial=realSolve(real.raw,out);real.hp=initial.complete?initial.score:-INF;int seen=0;vector<Itin> pool={best};
 for(int it=1;it<=maxit;it++){if(it%period==0)cur=ri(4)?best:pool[ri(pool.size())];
  auto p=cur.plan;int m=1+(ri(11)==0?1+ri(4):0);while(m--)adjustment(p);if(p==cur.plan)continue;auto v=calc(move(p));if(v.hp<=-INF)continue;seen++;
  int d=v.value-cur.value;double temp=top*pow(.016,double(it%period)/period);if(d>=0||double(ri(100000))/1e5<exp(double(d)/temp))cur=move(v);
  if(cur.value>best.value){best=cur;if(pool.size()<18)pool.push_back(best);else pool[ri(pool.size())]=best;}
  if(!cur.debt&&cur.low>0&&cur.hp>real.hp){auto r=realSolve(cur.raw);if(r.complete&&r.score>real.hp){real=cur;auto e=realSolve(real.raw,out);if(e.score!=r.score)throw runtime_error("uncompressed reproduction mismatch");real.hp=e.score;cerr<<it<<" hp "<<real.hp<<" shop change "<<real.left<<"\n";}}
  if(it%10000==0)cerr<<"iter "<<it<<" completed "<<seen<<" best "<<real.hp<<"\n";
 }
}
#endif
